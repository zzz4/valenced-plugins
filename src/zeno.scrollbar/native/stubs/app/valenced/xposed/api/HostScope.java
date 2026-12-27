package app.valenced.xposed.api;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;
public interface HostScope {
    app.valenced.bridge.ValencedBridge getBridge();
    void withAppActivity(Function1<? super android.app.Activity, Unit> block);
}
