package zeno.scrollbar;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import app.valenced.plugins.PluginBuilder;
import app.valenced.plugins.PluginScope;
import java.lang.ref.WeakReference;
import java.util.List;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;

/** Entry point: Valenced takes the PluginBuilder this class exposes. */
public final class ScrollbarNative {
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final Glide glide = new Glide();
    private static volatile WeakReference<Activity> activity = new WeakReference<>(null);

    public static PluginBuilder getPlugin() {
        PluginBuilder builder = new PluginBuilder();
        builder.start(new Function1<PluginScope, Unit>() {
            @Override public Unit invoke(PluginScope scope) {
                scope.withAppActivity(new Function1<Activity, Unit>() {
                    @Override public Unit invoke(Activity value) {
                        activity = new WeakReference<>(value);
                        return Unit.INSTANCE;
                    }
                });
                final Messages messages = messages(scope);
                main.post(new Runnable() { @Override public void run() { glide.messages = messages; } });
                // Called from the JS thread, sometimes every frame: they only leave a note for the main thread.
                scope.getBridge().registerMethod("zeno.scrollbar.grab", new Function1<List<? extends Object>, Object>() {
                    @Override public Object invoke(List<? extends Object> args) {
                        final int tag = ((Number) args.get(0)).intValue();
                        final boolean smooth = (Boolean) args.get(1), blur = (Boolean) args.get(2);
                        final double perScreen = ((Number) args.get(4)).doubleValue();
                        final int anchor = ((Number) args.get(5)).intValue();
                        glide.expect(((Number) args.get(3)).doubleValue(), ((Number) args.get(6)).doubleValue());
                        main.post(new Runnable() { @Override public void run() { glide.grab(find(tag), find(android.R.id.content), find(anchor), smooth, blur, perScreen); } });
                        return null;
                    }
                });
                scope.getBridge().registerMethod("zeno.scrollbar.to", new Function1<List<? extends Object>, Object>() {
                    @Override public Object invoke(List<? extends Object> args) {
                        return glide.to(((Number) args.get(0)).doubleValue(), ((Number) args.get(1)).intValue(), ((Number) args.get(2)).doubleValue()) ? glide.goal() : null;
                    }
                });
                scope.getBridge().registerMethod("zeno.scrollbar.under", new Function1<List<? extends Object>, Object>() {
                    @Override public Object invoke(List<? extends Object> args) { return glide.under(); }
                });
                scope.getBridge().registerMethod("zeno.scrollbar.drop", new Function1<List<? extends Object>, Object>() {
                    @Override public Object invoke(List<? extends Object> args) {
                        main.post(new Runnable() { @Override public void run() { glide.drop(); } });
                        return null;
                    }
                });
                scope.getBridge().registerMethod("zeno.scrollbar.stop", new Function1<List<? extends Object>, Object>() {
                    @Override public Object invoke(List<? extends Object> args) {
                        main.post(new Runnable() { @Override public void run() { glide.stop(); } });
                        return null;
                    }
                });
                scope.getBridge().registerMethod("zeno.scrollbar.stats", new Function1<List<? extends Object>, Object>() {
                    @Override public Object invoke(List<? extends Object> args) { return glide.stats(); }
                });
                return Unit.INSTANCE;
            }
        });
        builder.stop(new Function1<PluginScope, Unit>() {
            @Override public Unit invoke(PluginScope scope) {
                main.post(new Runnable() { @Override public void run() {
                    glide.stop();
                    if (glide.messages != null) glide.messages.dispose();
                    glide.messages = null;
                } });
                return Unit.INSTANCE;
            }
        });
        return builder;
    }

    /** Without them, index.js works out the date from the position. */
    private static Messages messages(PluginScope scope) {
        try {
            return new Messages(scope.getDexFinder().getClassLoader());
        } catch (ReflectiveOperationException | LinkageError e) {
            return null;
        }
    }

    private static View find(int tag) {
        Activity current = activity.get();
        return current == null ? null : current.getWindow().getDecorView().findViewById(tag);
    }
}
