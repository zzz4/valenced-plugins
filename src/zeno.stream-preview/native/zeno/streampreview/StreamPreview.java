package zeno.streampreview;

import android.app.Activity;
import android.app.Application;
import android.graphics.Point;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.View;
import app.valenced.plugins.PluginBuilder;
import app.valenced.plugins.PluginScope;
import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import java.lang.ref.WeakReference;
import java.lang.reflect.Method;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;
import kotlin.jvm.functions.Function2;

/** Entry point: Valenced takes the PluginBuilder this class exposes. */
public final class StreamPreview {
    private static final int LONGEST = 1440;
    private static final long SHOWN_MS = 100, HIDDEN_MS = 1000; // time between two copies
    private static final long LEAVE_MS = 1500; // longest trip back to Discord

    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final List<XC_MethodHook.Unhook> hooks = new ArrayList<>();
    private static volatile WeakReference<Activity> activity = new WeakReference<>(null);
    private static volatile WeakReference<View> view = new WeakReference<>(null);
    private static final ArrayDeque<Frame> frames = new ArrayDeque<>(); // taken outside Discord: the last three, oldest first
    private static volatile Frame own, still; // taken while Discord is in front, and the last one with the tile not moving
    private static Rect lastPlace;
    private static volatile boolean nudged;
    private static volatile boolean watching = true;
    private static volatile int session;
    private static volatile boolean busy;
    private static Executor worker = Executors.newSingleThreadExecutor();
    private static volatile boolean started = true;
    private static volatile long captureStart;
    private static volatile long lastCopy;
    private static final Preview preview = new Preview();

    public static PluginBuilder getPlugin() {
        PluginBuilder builder = new PluginBuilder();
        builder.start(new Function1<PluginScope, Unit>() {
            @Override public Unit invoke(PluginScope scope) {
                scope.withAppActivity(new Function1<Activity, Unit>() {
                    @Override public Unit invoke(Activity value) {
                        activity = new WeakReference<>(value);
                        value.getApplication().unregisterActivityLifecycleCallbacks(watcher);
                        value.getApplication().registerActivityLifecycleCallbacks(watcher);
                        return Unit.INSTANCE;
                    }
                });
                hookCapture(scope.getDexFinder().getClassLoader());
                scope.getBridge().registerAsyncMethod("zeno.stream-preview.attach", new Function2<Object, Object, Object>() {
                    @Override public Object invoke(Object args, Object continuation) {
                        final int tag = ((Number) ((List<?>) args).get(0)).intValue();
                        main.post(new Runnable() { @Override public void run() { attach(tag, 10); } });
                        return null;
                    }
                });
                scope.getBridge().registerAsyncMethod("zeno.stream-preview.watch", new Function2<Object, Object, Object>() {
                    @Override public Object invoke(Object args, Object continuation) {
                        watching = (Boolean) ((List<?>) args).get(0);
                        if (!watching) stopped();
                        return null;
                    }
                });
                scope.getBridge().registerAsyncMethod("zeno.stream-preview.ready", new Function2<Object, Object, Object>() {
                    @Override public Object invoke(Object args, Object continuation) {
                        return best() != null;
                    }
                });
                return Unit.INSTANCE;
            }
        });
        builder.stop(new Function1<PluginScope, Unit>() {
            @Override public Unit invoke(PluginScope scope) {
                for (XC_MethodHook.Unhook hook : hooks) hook.unhook();
                hooks.clear();
                Activity current = activity.get();
                if (current != null) current.getApplication().unregisterActivityLifecycleCallbacks(watcher);
                stopped();
                main.post(new Runnable() { @Override public void run() { detach(); } });
                return Unit.INSTANCE;
            }
        });
        return builder;
    }

    private static void hookCapture(ClassLoader loader) {
        try {
            for (Method method : Class.forName("org.webrtc.ScreenCapturerAndroid", false, loader).getDeclaredMethods()) {
                final String name = method.getName();
                Class<?>[] types = method.getParameterTypes();
                if (types.length == 1 && types[0].getName().equals("org.webrtc.VideoFrame")) {
                    hooks.add(XposedBridge.hookMethod(method, new XC_MethodHook() {
                        @Override protected void beforeHookedMethod(MethodHookParam param) { onFrame(param.args[0]); }
                    }));
                } else if (name.equals("startCapture") || name.equals("stopCapture")) {
                    hooks.add(XposedBridge.hookMethod(method, new XC_MethodHook() {
                        @Override protected void beforeHookedMethod(MethodHookParam param) {
                            if (name.equals("startCapture")) captureStart = SystemClock.uptimeMillis();
                            else stopped();
                        }
                    }));
                }
            }
        } catch (Throwable e) {
            Log.w("StreamPreview", "Can't read the stream, Discord's tile stays", e);
        }
    }

    /** Discord comes back in front: show what was on screen just before. */
    private static final Application.ActivityLifecycleCallbacks watcher = new Application.ActivityLifecycleCallbacks() {
        private boolean mine(Activity value) {
            Activity known = activity.get();
            if (known != null && known.getClass() != value.getClass()) return false;
            activity = new WeakReference<>(value);
            return true;
        }
        @Override public void onActivityStarted(Activity value) { if (mine(value)) { started = true; settle(); } }
        @Override public void onActivityResumed(Activity value) { if (mine(value)) settle(); } // back from picture in picture
        @Override public void onActivityStopped(Activity value) { if (value == activity.get()) { started = false; own = still = null; } }
        @Override public void onActivityPaused(Activity value) {}
        @Override public void onActivityCreated(Activity value, Bundle state) {}
        @Override public void onActivitySaveInstanceState(Activity value, Bundle state) {}
        @Override public void onActivityDestroyed(Activity value) {}
    };

    static float density() {
        Activity current = activity.get();
        return current == null ? 1 : current.getResources().getDisplayMetrics().density;
    }

    static boolean pictureInPicture() {
        try {
            Activity current = activity.get();
            return current != null && (Boolean) Activity.class.getMethod("isInPictureInPictureMode").invoke(current);
        } catch (Exception e) {
            return false; // before Android 7
        }
    }

    /**
     * Live, unless the tile fills the shared screen: the only thing left to film is then the tile itself, which ends up black.
     * It shows what was on screen before it grew, or the last app.
     */
    static Frame best() {
        Frame app, live = own, before = still;
        synchronized (frames) { app = frames.peekLast(); }
        if (live == null) return app;
        if (live.beside || !fillsScreen()) return live;
        return before != null ? before : app != null ? app : live;
    }

    /** Nothing new comes: Discord covers what it should film. */
    static boolean paused() { return best() != own; }

    /** Where the preview is on the screen, null if it isn't. */
    private static Rect place() {
        View target = view.get();
        Rect rect = new Rect();
        if (target == null || !target.isShown() || !target.getGlobalVisibleRect(rect)) return null;
        int[] window = new int[2];
        target.getRootView().getLocationOnScreen(window);
        rect.offset(window[0], window[1]);
        return rect;
    }

    private static Point screen() {
        Point size = new Point();
        activity.get().getWindowManager().getDefaultDisplay().getRealSize(size);
        return size;
    }

    static boolean fillsScreen() {
        Rect rect = place();
        if (rect == null) return false;
        Point screen = screen();
        return (long) rect.width() * rect.height() * 10 > (long) screen.x * screen.y * 6;
    }

    /** Forgets the images of the trip back to Discord: home screen, recent apps. */
    private static void settle() {
        long leave = SystemClock.uptimeMillis() - LEAVE_MS;
        synchronized (frames) { while (frames.size() > 1 && frames.peekLast().time > leave) frames.removeLast(); }
        showBest();
    }

    private static void showBest() {
        Frame frame = best();
        if (frame != null) preview.show(frame);
    }

    static boolean sameShape(int w, int h, int screenW, int screenH) {
        double a = (double) Math.min(w, h) / Math.max(w, h), b = (double) Math.min(screenW, screenH) / Math.max(screenW, screenH);
        return Math.abs(a - b) < 0.03;
    }

    private static boolean inFront() { return started && !pictureInPicture(); }

    /** On WebRTC's capture thread, which owns the frame until this returns. */
    private static void onFrame(Object videoFrame) {
        final long now = SystemClock.uptimeMillis();
        final boolean front = inFront();
        if (!watching) return;
        if (busy || now - lastCopy < (front ? SHOWN_MS : HIDDEN_MS)) {
            if (front) nudge();
            return;
        }
        lastCopy = now;
        try {
            boolean one = false, calm = false;
            if (front) {
                if (activity.get() == null) return;
                int w = Frame.size(videoFrame, "getRotatedWidth"), h = Frame.size(videoFrame, "getRotatedHeight");
                Point screen = screen();
                one = !sameShape(w, h, screen.x, screen.y); // one app next to Discord, but the first frames have a default size
                if (one ? now - captureStart < 3000 : (w > h) != (screen.x > screen.y) || fillsScreen()) {
                    main.post(new Runnable() { @Override public void run() { showBest(); } });
                    return;
                }
                Rect place = place();
                calm = place == null ? lastPlace == null : place.equals(lastPlace);
                lastPlace = place;
            }
            final boolean beside = one, unmoved = calm;
            final int mine = session;
            final Frame.Raw raw = Frame.grab(videoFrame, LONGEST);
            busy = true;
            worker.execute(new Runnable() {
                @Override public void run() {
                    try {
                        Frame frame = raw.convert();
                        frame.time = now;
                        frame.beside = beside;
                        if (mine == session && front == inFront()) keep(frame, front, unmoved);
                    } catch (Throwable e) {
                        failed(e, now);
                    } finally {
                        busy = false;
                    }
                }
            });
        } catch (Throwable e) {
            failed(e, now);
        }
    }

    /** Later, so a preview that is about to be live again doesn't blink. */
    static void redrawIn(long ms) {
        main.postDelayed(new Runnable() { @Override public void run() { preview.invalidateSelf(); } }, ms);
    }

    /** Frames only come when the screen changes, so a skipped one may be the last: draw again to get another. */
    private static void nudge() {
        if (nudged) return;
        nudged = true;
        main.postDelayed(new Runnable() {
            @Override public void run() {
                nudged = false;
                preview.invalidateSelf();
            }
        }, SHOWN_MS);
    }

    private static void failed(Throwable e, long now) {
        lastCopy = now + 2000; // the stream itself must never suffer from this
        Log.w("StreamPreview", e);
    }

    private static void keep(Frame frame, boolean front, boolean unmoved) {
        if (front) {
            own = frame;
            if (unmoved) still = frame;
            main.post(new Runnable() { @Override public void run() { showBest(); } });
        } else {
            own = still = null;
            synchronized (frames) {
                frames.addLast(frame);
                if (frames.size() > 3) frames.removeFirst();
            }
        }
    }

    private static void stopped() {
        session++;
        own = still = null;
        synchronized (frames) { frames.clear(); }
        main.post(new Runnable() { @Override public void run() { preview.clear(); } });
    }

    private static void attach(final int tag, final int tries) {
        Activity current = activity.get();
        View found = current == null ? null : current.getWindow().getDecorView().findViewById(tag);
        if (found == null) {
            // JS hears about a view before Android has it
            if (tries > 1) main.postDelayed(new Runnable() { @Override public void run() { attach(tag, tries - 1); } }, 16);
            return;
        }
        detach();
        view = new WeakReference<>(found);
        found.setForeground(preview);
        showBest();
    }

    private static void detach() {
        View old = view.get();
        if (old != null && old.getForeground() == preview) old.setForeground(null);
        view = new WeakReference<>(null);
    }
}
