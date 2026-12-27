package zeno.streampreview;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import java.util.Arrays;

/** The last image of the stream, fitted in the view it is the foreground of. */
final class Preview extends Drawable {
    private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private Bitmap bitmap;
    private Frame shown;
    private int rotation;

    /** On the main thread. */
    void show(Frame frame) {
        // Drawing changes the shared screen, which gives a new frame: the same image must not be drawn again
        if (shown != null && (shown == frame || Arrays.equals(shown.pixels, frame.pixels) && shown.width == frame.width)) return;
        shown = frame;
        if (bitmap == null || bitmap.getWidth() != frame.width || bitmap.getHeight() != frame.height) {
            bitmap = Bitmap.createBitmap(frame.width, frame.height, Bitmap.Config.ARGB_8888);
        }
        bitmap.setPixels(frame.pixels, 0, frame.width, 0, 0, frame.width, frame.height);
        rotation = frame.rotation;
        invalidateSelf();
    }

    void clear() {
        bitmap = null;
        shown = null;
        invalidateSelf();
    }

    @Override public void draw(Canvas canvas) {
        if (bitmap == null || StreamPreview.pictureInPicture()) return; // the small window is itself on the shared screen
        Rect bounds = getBounds();
        boolean sideways = rotation % 180 != 0;
        float w = sideways ? bitmap.getHeight() : bitmap.getWidth(), h = sideways ? bitmap.getWidth() : bitmap.getHeight();
        float scale = Math.min(bounds.width() / w, bounds.height() / h);
        if (!shown.beside && StreamPreview.fillsScreen()) scale *= 0.8f;
        Matrix matrix = new Matrix();
        matrix.postTranslate(-bitmap.getWidth() / 2f, -bitmap.getHeight() / 2f);
        matrix.postRotate(rotation);
        matrix.postScale(scale, scale);
        matrix.postTranslate(bounds.exactCenterX(), bounds.exactCenterY());
        canvas.drawBitmap(bitmap, matrix, paint);
    }

    @Override public void setAlpha(int alpha) { paint.setAlpha(alpha); }
    @Override public void setColorFilter(ColorFilter filter) { paint.setColorFilter(filter); }
    @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
}
