package zeno.chatstatus;

import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Knows who wrote each message and their status (sent by index.js), and gives chat rows their dot. */
final class StatusHooks extends XC_MethodHook {
    private static final String MESSAGE_VIEW = "com.discord.chat.presentation.message.MessageView";
    private static final String MESSAGE = "com.discord.chat.bridge.Message";
    // Any key works, as long as its first byte is not Android's own.
    private static final int DOT_TAG = 0x7e5a4353;
    // Must stay above MAX_MESSAGES in index.js, which does not send a message twice.
    private static final int MAX_MESSAGES = 4000;

    private final Object lock = new Object();
    private final Map<String, String> authors = new LinkedHashMap<String, String>(256, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
            return size() > MAX_MESSAGES;
        }
    };
    private final Map<String, Integer> statuses = new HashMap<>();
    private volatile int[] colors = new int[5];
    private final PlatformIcons icons = new PlatformIcons();

    // Main thread only
    private final Set<ViewGroup> rows = Collections.newSetFromMap(new WeakHashMap<ViewGroup, Boolean>());
    private final Map<ViewGroup, String> waiting = new WeakHashMap<>(); // rows shown before index.js told who wrote them
    private boolean disposed;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<XC_MethodHook.Unhook> unhooks = new ArrayList<>();
    private final Field messageId;

    StatusHooks(ClassLoader discord) throws ReflectiveOperationException {
        Class<?> message = discord.loadClass(MESSAGE);
        messageId = message.getDeclaredField("id");
        messageId.setAccessible(true);

        // R8 renames setMessage(message, context, eventHandler, ...), so it is recognized by its arguments.
        for (Method method : discord.loadClass(MESSAGE_VIEW).getDeclaredMethods()) {
            Class<?>[] types = method.getParameterTypes();
            if (types.length >= 3 && types[0] == message && !Modifier.isStatic(method.getModifiers()))
                unhooks.add(XposedBridge.hookMethod(method, this));
        }
        if (unhooks.isEmpty()) throw new NoSuchMethodException("MessageView.setMessage");
    }

    @Override protected void afterHookedMethod(MethodHookParam param) throws Throwable {
        if (disposed || param.args[0] == null) return;
        ViewGroup row = (ViewGroup) param.thisObject;
        String author, id = (String) messageId.get(param.args[0]);
        synchronized (lock) {
            author = authors.get(id);
        }
        if (author == null) waiting.put(row, id);
        else waiting.remove(row);
        bind(row, author);
    }

    private void bind(ViewGroup row, String author) {
        StatusDot dot = (StatusDot) row.getTag(DOT_TAG);
        if (dot == null) {
            if (author == null) return;
            dot = StatusDot.attach(row, icons);
            if (dot == null) return;
            row.setTag(DOT_TAG, dot);
            rows.add(row);
        }
        dot.author = author;
        show(dot, false);
    }

    private void show(StatusDot dot, boolean redraw) {
        Integer status;
        synchronized (lock) {
            status = statuses.get(dot.author);
        }
        int code = status == null ? StatusDot.NONE : status;
        dot.show(code & 7, code >> 3, colors[code & 7], redraw);
    }

    /** { messages: { messageId: userId }, users: { userId: status + 8 * platform }, colors: [none, online, idle, dnd, offline],
     *  icons: { platform: resource name } } */
    void put(String json) {
        boolean refresh = false, arrived = false, newIcons = false;
        try {
            JSONObject data = new JSONObject(json);
            JSONObject messages = data.optJSONObject("messages");
            JSONObject users = data.optJSONObject("users");
            JSONArray palette = data.optJSONArray("colors");
            synchronized (lock) {
                if (messages != null) for (Iterator<String> it = messages.keys(); it.hasNext(); ) {
                    String id = it.next();
                    authors.put(id, messages.getString(id));
                    arrived = true;
                }
                if (users != null) for (Iterator<String> it = users.keys(); it.hasNext(); ) {
                    String id = it.next();
                    int code = users.getInt(id);
                    if (code < 0 || (code & 7) > StatusDot.OFFLINE || code >> 3 > PlatformIcons.VR) code = StatusDot.NONE;
                    Integer old = statuses.put(id, code);
                    refresh |= old == null || old != code;
                }
            }
            JSONObject resources = data.optJSONObject("icons");
            if (resources != null) {
                String[] names = new String[PlatformIcons.VR + 1];
                for (int i = 1; i < names.length; i++) names[i] = resources.optString(String.valueOf(i), null);
                icons.set(names);
                refresh = newIcons = true;
            }
            if (palette != null) {
                int[] next = new int[5];
                for (int i = 0; i < next.length; i++) next[i] = (int) palette.getLong(i);
                colors = next;
                refresh = true;
            }
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        final boolean statuses = refresh, redraw = newIcons;
        if (refresh || arrived) main.post(new Runnable() {
            @Override public void run() {
                if (disposed) return;
                if (redraw) StatusDot.forgetShapes();
                if (statuses) for (ViewGroup row : rows) show((StatusDot) row.getTag(DOT_TAG), redraw);
                for (Map.Entry<ViewGroup, String> entry : new ArrayList<>(waiting.entrySet())) {
                    String author;
                    synchronized (lock) {
                        author = authors.get(entry.getValue());
                    }
                    if (author == null || entry.getKey() == null) continue;
                    waiting.remove(entry.getKey());
                    bind(entry.getKey(), author);
                }
            }
        });
    }

    void dispose() {
        for (XC_MethodHook.Unhook unhook : unhooks) unhook.unhook();
        main.post(new Runnable() {
            @Override public void run() {
                disposed = true;
                for (ViewGroup row : rows) {
                    ((StatusDot) row.getTag(DOT_TAG)).detach();
                    row.setTag(DOT_TAG, null);
                }
                rows.clear();
                waiting.clear();
            }
        });
    }
}
