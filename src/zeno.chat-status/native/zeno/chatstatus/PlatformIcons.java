package zeno.chatstatus;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.view.View;

/** Discord's own platform icons, by the resource names index.js sends. Used on the main thread, except set. */
final class PlatformIcons {
    static final int DESKTOP = 1, MOBILE = 2, WEB = 3, CONSOLE = 4, VR = 5;

    private volatile String[] names = new String[VR + 1];
    private String[] loaded;
    private final Bitmap[] icons = new Bitmap[VR + 1];

    void set(String[] names) {
        this.names = names;
    }

    /** The icon without its transparent margins, null when Discord does not have it. */
    Bitmap get(View view, int platform) {
        String[] current = names;
        if (loaded != current) {
            for (int i = 1; i <= VR; i++) icons[i] = current[i] == null ? null : load(view, current[i]);
            loaded = current;
        }
        return icons[platform];
    }

    private static Bitmap load(View view, String name) {
        String app = view.getContext().getPackageName();
        int id = view.getResources().getIdentifier(name, "drawable", app);
        // Icon packs name their files with single underscores.
        if (id == 0) id = view.getResources().getIdentifier(name.replaceAll("_+", "_"), "drawable", app);
        Drawable drawable = id == 0 ? null : view.getContext().getDrawable(id);
        if (drawable == null || drawable.getIntrinsicWidth() <= 0 || drawable.getIntrinsicHeight() <= 0) return null;

        int w = drawable.getIntrinsicWidth(), h = drawable.getIntrinsicHeight();
        Bitmap full = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        drawable = drawable.mutate();
        drawable.setBounds(0, 0, w, h);
        drawable.draw(new Canvas(full));

        int[] pixels = new int[w * h];
        full.getPixels(pixels, 0, w, 0, 0, w, h);
        int left = w, top = h, right = -1, bottom = -1;
        for (int i = 0; i < pixels.length; i++) {
            if (pixels[i] >>> 24 < 32) continue;
            left = Math.min(left, i % w);
            right = Math.max(right, i % w);
            top = Math.min(top, i / w);
            bottom = i / w;
        }
        return right < 0 ? null : Bitmap.createBitmap(full, left, top, right - left + 1, bottom - top + 1);
    }
}
