package zeno.chatstatus;

import app.valenced.plugins.PluginBuilder;
import app.valenced.plugins.PluginScope;
import java.util.List;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;

/** Entry point: Valenced takes the PluginBuilder this class exposes. */
public final class ChatStatus {
    private static StatusHooks hooks;

    public static PluginBuilder getPlugin() {
        PluginBuilder builder = new PluginBuilder();
        builder.start(new Function1<PluginScope, Unit>() {
            @Override public Unit invoke(PluginScope scope) {
                try {
                    hooks = new StatusHooks(scope.getDexFinder().getClassLoader());
                } catch (ReflectiveOperationException e) {
                    throw new IllegalStateException("Discord's chat message view was not found", e);
                }
                scope.getBridge().registerMethod("zeno.chat-status.put", new Function1<List<? extends Object>, Object>() {
                    @Override public Object invoke(List<? extends Object> args) {
                        StatusHooks current = hooks;
                        if (current != null) current.put((String) args.get(0));
                        return null;
                    }
                });
                return Unit.INSTANCE;
            }
        });
        builder.stop(new Function1<PluginScope, Unit>() {
            @Override public Unit invoke(PluginScope scope) {
                if (hooks != null) hooks.dispose();
                hooks = null;
                return Unit.INSTANCE;
            }
        });
        return builder;
    }
}
