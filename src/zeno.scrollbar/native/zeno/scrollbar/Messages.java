package zeno.scrollbar;

import android.view.View;
import android.view.ViewGroup;
import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.WeakHashMap;

/** Knows which message each row of the chat shows. Main thread only, once made. */
final class Messages extends XC_MethodHook {
    private final Map<View, String> shown = new WeakHashMap<>();
    private final List<XC_MethodHook.Unhook> unhooks = new ArrayList<>();
    private final Field id;

    Messages(ClassLoader discord) throws ReflectiveOperationException {
        Class<?> message = discord.loadClass("com.discord.chat.bridge.Message");
        id = message.getDeclaredField("id");
        id.setAccessible(true);
        // R8 renames setMessage(message, context, eventHandler, ...), so it is recognized by its arguments.
        for (Method method : discord.loadClass("com.discord.chat.presentation.message.MessageView").getDeclaredMethods()) {
            Class<?>[] types = method.getParameterTypes();
            if (types.length >= 3 && types[0] == message && !Modifier.isStatic(method.getModifiers()))
                unhooks.add(XposedBridge.hookMethod(method, this));
        }
    }

    @Override protected void afterHookedMethod(MethodHookParam param) throws Throwable {
        if (param.args[0] != null) shown.put((View) param.thisObject, (String) id.get(param.args[0]));
    }

    /** The message at this height of the list, from its top to the next one's. A date line counts as the message below it. */
    String at(ViewGroup list, double y) {
        View above = null, below = null;
        for (int i = 0; i < list.getChildCount(); i++) {
            View row = list.getChildAt(i);
            if (row.getTop() <= y) { if (above == null || row.getTop() > above.getTop()) above = row; }
            else if (below == null || row.getTop() < below.getTop()) below = row;
        }
        String found = above == null ? null : of(above);
        return found != null || below == null ? found : of(below);
    }

    private String of(View row) {
        String found = shown.get(row);
        if (found == null && row instanceof ViewGroup)
            for (int i = 0; i < ((ViewGroup) row).getChildCount() && found == null; i++) found = of(((ViewGroup) row).getChildAt(i));
        return found;
    }

    void dispose() { for (XC_MethodHook.Unhook unhook : unhooks) unhook.unhook(); }
}
