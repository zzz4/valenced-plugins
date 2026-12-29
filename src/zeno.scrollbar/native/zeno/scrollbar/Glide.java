package zeno.scrollbar;

import android.graphics.Shader;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Choreographer;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityEvent;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;

/**
 * Moves the chat list by pixels, once per screen frame. Discord's own command only knows whole messages,
 * so a slow drag jumps from one to the next.
 *
 * The same gesture always moves the chat by about the same distance, whatever the size of the messages.
 * Positions are counted in rows from the newest message to the top of the screen: loading older messages
 * doesn't change them. The list is a RecyclerView whose methods R8 renamed, so only the ones it
 * overrides from Android are used: scrollBy, onTouchEvent and onInitializeAccessibilityEvent.
 * If the last one says nothing, the row numbers are read from the rows themselves.
 */
final class Glide implements Choreographer.FrameCallback {
    private static final double TAU = 70; // ms: a smooth scroll covers 63% of the way in this time
    static final double FAR = 2.5; // screens: beyond, index.js jumps with Discord's command first
    private static final long JUMP_MS = 150; // how long that jump is waited for

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable start = new Runnable() { @Override public void run() { start(); } };

    // Written by one thread, read by the other
    private volatile double wanted = 1, done = 1; // where the thumb is, where it was last followed: 0 at the top
    private volatile int rows = 1; // how many the chat has, for a list that doesn't say
    private volatile boolean moved, ready, failed = true;
    private volatile double debt; // pixels left to scroll, towards older messages
    private volatile double now, span = 1, average = 1, slope, base, height = 1;
    private volatile boolean atTop, atBottom;
    private volatile double badge; // where the date bubble is, in pixels from the anchor
    private volatile String under; // the message next to it

    // Main thread only
    Messages messages; // null when Discord's message view wasn't found
    private View anchor;
    private ViewGroup list;
    private boolean smooth, blur, held, running;
    private long lastFrame, farSince;
    private volatile int count;
    private int from, to, misses;
    private volatile boolean reversed;
    private double rowHeight;
    private int blurred;
    private double blurRadius;

    // How a row knows its number: row.getLayoutParams().holder.number. Found once, as the names are scrambled.
    private Field holder, number;
    private static final int NO_COUNT = 1000000; // the rows don't know how many they are
    private static final double END = 1e9; // pixels: all the way

    private int frames, slow, longest;
    private volatile String found = "never grabbed"; // for the debug report

    /** From the JS thread, before grab gets its turn on the main thread. */
    void expect(double frac, double badge) {
        this.badge = badge;
        under = null;
        failed = moved = ready = false;
        wanted = done = frac;
        debt = 0;
    }

    /**
     * @param window where to look for the chat when root isn't it
     * @param anchor what the badge's place is counted from
     * @param perScreen how many rows a screen usually shows in this chat, 0 when unknown
     */
    void grab(View root, View window, View anchor, boolean smooth, boolean blur, double perScreen) {
        stop();
        this.anchor = anchor;
        this.smooth = smooth;
        this.blur = blur;
        held = true;
        misses = 0;
        list = findList(root, false);
        if (list == null) list = findList(window, true);
        boolean readable = list != null && read();
        found = "root=" + name(root) + " list=" + name(list) + " rows=" + (list == null ? 0 : list.getChildCount())
                + (readable ? " at=" + from + "-" + to + "/" + count + " reversed=" + reversed : " unreadable " + describe());
        if (!readable) {
            failed = true;
            return;
        }
        // Stops a fling, like any native scrollbar. It is what Android sends when a touch is taken away.
        long time = SystemClock.uptimeMillis();
        MotionEvent cancel = MotionEvent.obtain(time, time, MotionEvent.ACTION_CANCEL, 0, 0, 0);
        list.onTouchEvent(cancel);
        cancel.recycle();
        average = perScreen > 0 ? height / perScreen : rowHeight;
        base = slope = 0;
        ready = true;
        look();
        if (moved) start();
    }

    /** From the JS thread. False when the list can't be moved this way. */
    boolean to(double frac, int rows, double badge) {
        if (failed) return false;
        this.badge = badge;
        this.rows = rows;
        wanted = frac;
        moved = true;
        main.post(start);
        return true;
    }

    /**
     * From the JS thread: how far the list still is, in screens, positive towards older messages, then the row
     * it goes to, how many there are and how many are on screen. Empty as long as the list wasn't read.
     */
    String goal() {
        if (!ready) return "";
        double frac = wanted, left = frac <= 0 ? above() * average : frac >= 1 ? -below() * average
                : debt + (done - frac) * slope(done, done > frac) * average;
        if (left > 0 ? atTop : atBottom) left = 0;
        return left / height + "|" + (above() - left / average) + "|" + total() + "|" + span;
    }

    /** The message next to the date bubble, null when unknown. */
    String under() { return under; }

    private void look() {
        if (messages == null || anchor == null || !anchor.isAttachedToWindow()) return;
        int[] from = new int[2], to = new int[2];
        anchor.getLocationInWindow(from);
        list.getLocationInWindow(to);
        under = messages.at(list, from[1] + badge - to[1]);
    }

    private int total() { return count == NO_COUNT ? rows : count; }
    private double above() { return Math.max(0, (reversed ? total() : count) - now); }
    private double below() { return Math.max(0, total() - above() - span); }

    /**
     * Rows to cross for the whole track. The same everywhere, except to reach the end of the chat together with the
     * thumb: when the rows left are more or less than expected, it changes a little, and never at once.
     */
    private double slope(double frac, boolean up) {
        double fit = up ? above() / Math.max(0.02, frac) : below() / Math.max(0.02, 1 - frac);
        double usual = base > 0 ? base : Math.max(1, above() + below());
        return Math.max(0.6 * usual, Math.min(1.5 * usual, fit));
    }

    /** What the thumb did since the last time, in pixels. */
    private void follow() {
        double frac = wanted, by = done - frac;
        if (frac <= 0 || frac >= 1) debt = frac <= 0 ? END : -END;
        else if (by != 0) {
            if (Math.abs(debt) > END / 2) debt = 0;
            double next = slope(done, by > 0);
            if (base == 0) {
                base = Math.max(1, above() + below());
                slope = next;
            }
            slope += (next - slope) * (1 - Math.exp(-Math.abs(by) / 0.06));
            debt += by * slope * average;
        }
        done = frac;
    }

    void drop() {
        held = false;
        if (!running) stop();
    }

    void stop() {
        if (running) Choreographer.getInstance().removeFrameCallback(this);
        running = held = false;
        setBlur(0);
        blurRadius = 0;
        list = null;
        anchor = null;
    }

    String stats() {
        String out = "frames=" + frames + " slow=" + slow + " longest=" + longest + "ms failed=" + failed + " " + found;
        frames = slow = longest = 0;
        return out;
    }

    private void start() {
        if (running || list == null || failed || !ready) return;
        running = true;
        lastFrame = farSince = 0;
        Choreographer.getInstance().postFrameCallback(this);
    }

    @Override public void doFrame(long nanos) {
        if (!running) return;
        double dt = lastFrame == 0 ? 8 : Math.max(1, Math.min(50, (nanos - lastFrame) / 1e6));
        if (lastFrame != 0) {
            int ms = (int) ((nanos - lastFrame) / 1000000);
            frames++;
            if (ms > 20) slow++;
            longest = Math.max(longest, ms);
        }
        lastFrame = nanos;
        double before = now;
        int rows = count;
        // No position while the list applies new messages: that takes a frame
        if (!list.isAttachedToWindow() || !read()) {
            if (++misses > 30) { failed = true; stop(); }
            else Choreographer.getInstance().postFrameCallback(this);
            return;
        }
        misses = 0;
        // The jump index.js asked for: that much is done. Otherwise the messages themselves changed.
        if (farSince != 0 && count == rows && Math.abs(now - before) > 0.5 && Math.abs(debt) < END / 2) debt -= (now - before) * average;
        follow();

        double screens = Math.abs(debt) / height;
        if (screens <= FAR) farSince = 0;
        else if (farSince == 0) farSince = nanos;
        boolean stuck = !list.canScrollVertically(debt > 0 ? -1 : 1);
        boolean waiting = !stuck && farSince != 0 && (nanos - farSince) / 1000000 < JUMP_MS;

        if (stuck) debt = 0;
        else if (!waiting && Math.abs(debt) >= 0.5) {
            double part = smooth ? debt * (1 - Math.exp(-dt / TAU)) : debt;
            double limit = 1.5 * list.getHeight();
            int step = (int) Math.round(Math.max(-limit, Math.min(limit, part)));
            if (step == 0) step = debt > 0 ? 1 : -1;
            list.scrollBy(0, -step);
            debt -= step;
            // The average follows the messages, slowly enough to never be felt
            if (read()) average += (rowHeight - average) * Math.min(1, Math.abs(step) / (8 * height));
        }
        look();
        boolean arrived = !waiting && Math.abs(debt) < 1;

        if (blur) {
            // Also counts the jumps, which hides them
            double speed = arrived ? 0 : Math.abs(now - before) * rowHeight / dt / list.getResources().getDisplayMetrics().density;
            blurRadius += (Math.max(0, Math.min(20, (speed - 0.6) * 4)) - blurRadius) * 0.35;
            if (blurRadius < 1 && arrived) blurRadius = 0;
            setBlur((int) blurRadius);
        }
        if (!arrived || blurRadius > 0) {
            Choreographer.getInstance().postFrameCallback(this);
        } else {
            running = false;
            if (!held) stop();
        }
    }

    /** Reads where the list is. False when it doesn't say. */
    private boolean read() {
        int n = list.getChildCount();
        if (n == 0) return false;
        AccessibilityEvent event = AccessibilityEvent.obtain();
        event.setItemCount(-1);
        event.setFromIndex(-1);
        event.setToIndex(-1);
        list.onInitializeAccessibilityEvent(event);
        int total = event.getItemCount(), a = event.getFromIndex(), b = event.getToIndex();
        event.recycle();
        boolean silent = total <= 0 || a < 0 || b < a;
        if (silent && !findNumber()) return false;

        int top = list.getPaddingTop(), bottom = list.getHeight() - list.getPaddingBottom();
        int one = -1, other = -1;
        for (int i = 0; i < n; i++) {
            View child = list.getChildAt(i);
            if (child.getBottom() <= top || child.getTop() >= bottom) continue;
            if (one < 0) one = i;
            other = i;
        }
        if (one < 0) return false;
        if (silent) {
            a = numberOf(list.getChildAt(one));
            b = numberOf(list.getChildAt(other));
            if (a < 0 || b - a != other - one) return false;
            total = NO_COUNT;
        }
        reversed = n > 1 && list.getChildAt(0).getTop() > list.getChildAt(n - 1).getTop();
        // The list also counts a row of which only the margin shows, at the top edge
        if (b - a > other - one) {
            if (!reversed && list.getChildAt(one).getTop() > top) a++;
            else if (reversed && list.getChildAt(other).getTop() > top) b--;
        }
        atTop = !list.canScrollVertically(-1);
        atBottom = !list.canScrollVertically(1);
        count = total;
        height = Math.max(1, bottom - top);
        from = a;
        to = b;
        span = other - one + 1;
        int low = Math.min(list.getChildAt(one).getTop(), list.getChildAt(other).getTop());
        int high = Math.max(list.getChildAt(one).getBottom(), list.getChildAt(other).getBottom());
        rowHeight = Math.max(1, (high - low) / span);
        View edge = list.getChildAt(reversed ? other : one);
        double hidden = Math.max(0, Math.min(1, (double) (top - edge.getTop()) / Math.max(1, edge.getHeight())));
        now = reversed ? b + 1 - hidden : count - a - hidden;
        return true;
    }

    /** Finds the number each row holds: the one that goes up by one from a row to the next. */
    private boolean findNumber() {
        int n = list.getChildCount();
        if (number != null) return true;
        if (n < 3) return false;
        try {
            for (Field outer : fields(list.getChildAt(0).getLayoutParams().getClass())) {
                if (outer.getType().isPrimitive() || outer.getType().getName().startsWith("android.")) continue;
                outer.setAccessible(true);
                for (Field inner : fields(outer.getType())) {
                    if (inner.getType() != int.class) continue;
                    inner.setAccessible(true);
                    holder = outer;
                    number = inner;
                    boolean follows = numberOf(list.getChildAt(0)) >= 0;
                    for (int i = 1; i < n && follows; i++)
                        follows = numberOf(list.getChildAt(i)) == numberOf(list.getChildAt(i - 1)) + 1;
                    if (follows) return true;
                }
            }
        } catch (RuntimeException e) {
            // Not a list whose rows know their number
        }
        holder = number = null;
        return false;
    }

    private static List<Field> fields(Class<?> type) {
        List<Field> all = new ArrayList<>();
        for (; type != null && type != Object.class && !type.getName().startsWith("android."); type = type.getSuperclass())
            for (Field field : type.getDeclaredFields()) if (!Modifier.isStatic(field.getModifiers())) all.add(field);
        return all;
    }

    private int numberOf(View row) {
        try {
            Object value = holder.get(row.getLayoutParams());
            return value == null ? -1 : number.getInt(value);
        } catch (IllegalAccessException | IllegalArgumentException e) {
            return -1;
        }
    }

    private static String name(Object value) { return value == null ? "none" : value.getClass().getName(); }

    private String describe() {
        if (list == null || list.getChildCount() == 0) return "";
        View row = list.getChildAt(0);
        StringBuilder out = new StringBuilder("row=" + name(row) + " params=" + name(row.getLayoutParams()) + " fields=");
        for (Field field : fields(row.getLayoutParams().getClass())) {
            out.append(field.getType().getName()).append(' ');
            for (Field inner : fields(field.getType())) out.append(inner.getType().getSimpleName()).append(',');
        }
        AccessibilityEvent event = AccessibilityEvent.obtain();
        list.onInitializeAccessibilityEvent(event);
        return out.append(" event=" + event.getFromIndex() + "-" + event.getToIndex() + "/" + event.getItemCount()
                + " size=" + list.getWidth() + "x" + list.getHeight() + " first=" + row.getTop() + "-" + row.getBottom()).toString();
    }

    private static boolean isList(ViewGroup group) {
        try {
            return group.getClass().getMethod("scrollBy", int.class, int.class).getDeclaringClass() != View.class
                    && (group.canScrollVertically(1) || group.canScrollVertically(-1));
        } catch (NoSuchMethodException e) {
            return false;
        }
    }

    /** The view with this tag, or the first list in it. In the whole window, only a visible one with messages. */
    private static ViewGroup findList(View view, boolean chatOnly) {
        if (!(view instanceof ViewGroup) || chatOnly && !view.isShown()) return null;
        ViewGroup group = (ViewGroup) view;
        if (isList(group)) {
            if (!chatOnly) return group;
            for (int i = 0; i < group.getChildCount(); i++)
                if (group.getChildAt(i).getClass().getName().startsWith("com.discord.chat.")) return group;
            return null;
        }
        // The chat in front is drawn last
        for (int i = group.getChildCount() - 1; i >= 0; i--) {
            ViewGroup found = findList(group.getChildAt(i), chatOnly);
            if (found != null) return found;
        }
        return null;
    }

    /** Vertical only, like something that moves fast. Android 12 and newer. */
    private void setBlur(int radius) {
        if (radius == blurred || list == null) return;
        blurred = radius;
        if (Build.VERSION.SDK_INT < 31) return;
        try {
            Class<?> effect = Class.forName("android.graphics.RenderEffect");
            Method create = effect.getMethod("createBlurEffect", float.class, float.class, Shader.TileMode.class);
            View.class.getMethod("setRenderEffect", effect)
                    .invoke(list, radius == 0 ? null : create.invoke(null, 0f, (float) radius, Shader.TileMode.CLAMP));
        } catch (ReflectiveOperationException e) {
            blur = false;
        }
    }
}
