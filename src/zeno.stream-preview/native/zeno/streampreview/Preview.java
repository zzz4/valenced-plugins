package zeno.streampreview;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.os.SystemClock;
import java.util.Arrays;

/** The last image of the stream, fitted in the view it is the foreground of. */
final class Preview extends Drawable {
    private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private Bitmap bitmap;
    private Frame shown;
    private static final long PAUSED_MS = 1000;
    private long since;
    private int rotation;

    /** On the main thread. */
    void show(Frame frame) {
        // Drawing changes the shared screen, which gives a new frame: the same image must not be drawn again
        if (shown != null && (shown == frame || Arrays.equals(shown.pixels, frame.pixels) && shown.width == frame.width)) return;
        shown = frame;
        since = SystemClock.uptimeMillis();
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
        float dp = StreamPreview.density(), x = bounds.exactCenterX(), y = bounds.exactCenterY();
        // In full size it would only repeat itself until it is black. Smaller, between the header and the button, it is a mirror.
        boolean mirror = StreamPreview.filmsItself();
        if (mirror) {
            scale *= 0.62f;
            y -= 0.02f * bounds.height();
        }
        Matrix matrix = new Matrix();
        matrix.postTranslate(-bitmap.getWidth() / 2f, -bitmap.getHeight() / 2f);
        matrix.postRotate(rotation);
        matrix.postScale(scale, scale);
        matrix.postTranslate(x, y);
        canvas.drawBitmap(bitmap, matrix, paint);
        if (mirror) {
            Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
            edge.setStyle(Paint.Style.STROKE);
            edge.setStrokeWidth(1.5f * dp);
            edge.setColor(0x66ffffff);
            canvas.drawRect(x - w * scale / 2, y - h * scale / 2, x + w * scale / 2, y + h * scale / 2, edge);
        }
        // Else a still image looks like a bug. Not on the thumbnails.
        if (bounds.width() <= 240 * dp || !StreamPreview.paused()) return;
        long left = since + PAUSED_MS - SystemClock.uptimeMillis();
        if (left <= 0) label(canvas, bounds, dp);
        else StreamPreview.redrawIn(left);
    }

    /** At the top, under the call's header when the tile is tall. */
    private void label(Canvas canvas, Rect bounds, float dp) {
        Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
        text.setTextSize(13 * dp);
        text.setTextAlign(Paint.Align.CENTER);
        text.setTypeface(Typeface.DEFAULT_BOLD);
        float x = bounds.exactCenterX(), y = bounds.top + (bounds.height() > 500 * dp ? 120 : 26) * dp;
        float half = text.measureText("Paused") / 2 + 12 * dp;
        text.setColor(0xb3000000);
        canvas.drawRoundRect(new RectF(x - half, y - 14 * dp, x + half, y + 14 * dp), 14 * dp, 14 * dp, text);
        text.setColor(0xffffffff);
        canvas.drawText("Paused", x, y + 4.7f * dp, text);
    }

    @Override public void setAlpha(int alpha) { paint.setAlpha(alpha); }
    @Override public void setColorFilter(ColorFilter filter) { paint.setColorFilter(filter); }
    @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
}
