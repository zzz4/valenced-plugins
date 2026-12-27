package zeno.chatstatus;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffColorFilter;
import android.graphics.PorterDuffXfermode;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.util.SparseArray;
import android.view.View;
import android.view.ViewGroup;

/**
 * The status on one chat row. The dot is in the row's overlay, which Android draws after every child,
 * so it is above the avatar and its decoration. Both get a hole around the dot, so the row's own
 * background shows there, whatever it is (theme, wallpaper, mention highlight).
 */
final class StatusDot {
    static final int NONE = 0, ONLINE = 1, IDLE = 2, DND = 3, OFFLINE = 4;

    private final ViewGroup row;
    private final View avatar;
    private final PlatformIcons icons;
    private final Mark mark = new Mark();
    private final Hole[] holes;

    /** Who wrote the message this row shows, null when unknown. */
    String author;
    private int status = NONE, platform;

    /** Null when this row has no avatar. */
    static StatusDot attach(ViewGroup row, PlatformIcons icons) {
        View avatar = child(row, "author_avatar");
        return avatar == null ? null : new StatusDot(row, avatar, child(row, "author_avatar_decoration"), icons);
    }

    // Not findViewById: messages nested in the row have views with the same ids.
    private static View child(ViewGroup row, String name) {
        int id = row.getResources().getIdentifier(name, "id", row.getContext().getPackageName());
        for (int i = 0; id != 0 && i < row.getChildCount(); i++)
            if (row.getChildAt(i).getId() == id) return row.getChildAt(i);
        return null;
    }

    private StatusDot(ViewGroup row, View avatar, View decoration, PlatformIcons icons) {
        this.row = row;
        this.avatar = avatar;
        this.icons = icons;
        holes = decoration == null
            ? new Hole[] { new Hole(avatar) }
            : new Hole[] { new Hole(avatar), new Hole(decoration) };
        row.getOverlay().add(mark);
    }

    /** Runs for every row that scrolls in, so it only touches what changed. */
    void show(int status, int platform, int color, boolean redraw) {
        boolean same = !redraw && this.status == status && this.platform == platform && mark.paint.getColor() == color;
        if (same && status == NONE) return;
        if (!same) {
            this.status = status;
            this.platform = platform;
            mark.paint.setColor(color);
            mark.tint.setColorFilter(new PorterDuffColorFilter(color, PorterDuff.Mode.SRC_IN));
        }
        // A hole costs a new layer: only when it changes, or if another plugin removed the layer
        for (Hole hole : holes) if (!same || hole.view.getLayerType() == View.LAYER_TYPE_NONE) hole.update();
        row.invalidate();
    }

    /** Shapes already computed, by kind and avatar size. Main thread only, as everything that draws. */
    private static final SparseArray<Path> shapes = new SparseArray<>();

    static void forgetShapes() { shapes.clear(); }

    void detach() {
        status = NONE;
        row.getOverlay().remove(mark);
        for (Hole hole : holes) hole.detach();
    }

    /** Null shows the plain dot. */
    private Bitmap icon() {
        return platform == 0 ? null : icons.get(row, platform);
    }

    private boolean visible() {
        return status != NONE && avatar.getVisibility() == View.VISIBLE && avatar.getWidth() > 0;
    }

    /** Discord's status dot, on an avatar of size s whose corner is 0,0. */
    static Path dot(int status, float s) {
        int key = status << 16 | (int) s;
        Path path = shapes.get(key), cut = new Path();
        if (path != null) return path;
        path = new Path();
        shapes.put(key, path);
        path.addCircle(0.85f * s, 0.85f * s, 0.15f * s, Path.Direction.CW);
        if (status == IDLE) cut.addCircle(0.775f * s, 0.775f * s, 0.1125f * s, Path.Direction.CW);
        if (status == DND) box(cut, 0.7375f * s, 0.8125f * s, 0.9625f * s, 0.8875f * s, 0.0375f * s);
        if (status == OFFLINE) cut.addCircle(0.85f * s, 0.85f * s, 0.075f * s, Path.Direction.CW);
        path.op(cut, Path.Op.DIFFERENCE);
        return path;
    }

    /** Where a platform's icon goes: centered in its box, as big as fits. */
    static RectF place(int platform, Bitmap icon, float s) {
        float x = 0.865f * s, y = 0.79f * s, w = 0.37f * s, h = 0.345f * s;
        if (platform == PlatformIcons.MOBILE) { w = 0.29f * s; h = 0.44f * s; }
        if (platform == PlatformIcons.WEB) w = h = 0.4f * s;
        if (platform == PlatformIcons.CONSOLE) { w = 0.39f * s; h = 0.375f * s; }
        if (platform == PlatformIcons.VR) { w = 0.5f * s; h = 0.32f * s; }
        float scale = Math.min(w / icon.getWidth(), h / icon.getHeight()) / 2;
        w = icon.getWidth() * scale;
        h = icon.getHeight() * scale;
        return new RectF(x - w, y - h, x + w, y + h);
    }

    /** What is erased around the dot, or around the icon at r. */
    static Path gap(int platform, RectF r, float s) {
        int key = (r == null ? 8 : 8 + platform) << 16 | (int) s;
        Path path = shapes.get(key);
        if (path != null) return path;
        path = new Path();
        shapes.put(key, path);
        float p = 0.05f * s;
        if (r == null) {
            path.addCircle(0.85f * s, 0.85f * s, 0.215f * s, Path.Direction.CW);
        } else if (platform == PlatformIcons.WEB) {
            path.addCircle(r.centerX(), r.centerY(), r.width() / 2 + p, Path.Direction.CW);
        } else if (platform == PlatformIcons.DESKTOP) {
            // The screen, then its narrower foot
            float body = r.top + r.height() * 0.77f, foot = r.width() * 0.24f + p;
            box(path, r.left - p, r.top - p, r.right + p, body + p, 0.09f * s);
            box(path, r.centerX() - foot, body, r.centerX() + foot, r.bottom + p, p);
        } else {
            box(path, r.left - p, r.top - p, r.right + p, r.bottom + p, 0.1f * s);
        }
        return path;
    }

    private static void box(Path path, float left, float top, float right, float bottom, float radius) {
        path.addRoundRect(new RectF(left, top, right, bottom), radius, radius, Path.Direction.CW);
    }

    private abstract static class Overlay extends Drawable {
        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        @Override public void setAlpha(int alpha) {}
        @Override public void setColorFilter(ColorFilter filter) {}
        @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }

    private final class Mark extends Overlay {
        final Paint tint = new Paint(Paint.FILTER_BITMAP_FLAG);

        @Override public void draw(Canvas canvas) {
            if (!visible()) return;
            float size = avatar.getWidth();
            canvas.save();
            canvas.translate(avatar.getX(), avatar.getY());
            Bitmap icon = icon();
            if (icon == null) canvas.drawPath(dot(status, size), paint);
            else canvas.drawBitmap(icon, null, place(platform, icon, size), tint);
            canvas.restore();
        }
    }

    private final class Hole extends Overlay {
        private final View view;
        private boolean ownsLayer;

        Hole(View view) {
            this.view = view;
            paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.CLEAR));
            view.getOverlay().add(this);
        }

        void update() {
            // In its own layer, erasing only touches this view and not what is behind it.
            if (status != NONE && view.getLayerType() == View.LAYER_TYPE_NONE) {
                view.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                ownsLayer = true;
            }
            view.invalidate();
        }

        void detach() {
            view.getOverlay().remove(this);
            if (ownsLayer) view.setLayerType(View.LAYER_TYPE_NONE, null);
        }

        @Override public void draw(Canvas canvas) {
            // Without a layer (another plugin removed it) erasing would leave a black disc.
            if (!visible() || view.getLayerType() == View.LAYER_TYPE_NONE) return;
            float size = avatar.getWidth();
            canvas.save();
            canvas.translate(avatar.getX() - view.getX(), avatar.getY() - view.getY());
            Bitmap icon = icon();
            canvas.drawPath(gap(platform, icon == null ? null : place(platform, icon, size), size), paint);
            canvas.restore();
        }
    }
}
