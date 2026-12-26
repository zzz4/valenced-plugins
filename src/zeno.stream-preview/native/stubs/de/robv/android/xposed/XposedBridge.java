package de.robv.android.xposed;
public final class XposedBridge {
    public static final java.util.List<XC_MethodHook> hooks = new java.util.ArrayList<>();
    public static XC_MethodHook.Unhook hookMethod(java.lang.reflect.Member method, XC_MethodHook callback) { hooks.add(callback); return callback.new Unhook(); }
}
