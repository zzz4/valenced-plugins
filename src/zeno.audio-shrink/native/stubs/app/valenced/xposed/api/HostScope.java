package app.valenced.xposed.api;
import android.content.Context;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;
public interface HostScope {
    app.valenced.bridge.ValencedBridge getBridge();
    void withAppContext(Function1<? super Context, Unit> block);
}
