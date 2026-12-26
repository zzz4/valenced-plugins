package zeno.audioshrink;

import android.content.Context;
import app.valenced.plugins.PluginBuilder;
import app.valenced.plugins.PluginScope;
import java.util.List;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;
import kotlin.jvm.functions.Function2;

/** Entry point: Valenced takes the PluginBuilder this class exposes. */
public final class AudioShrink {
    private static volatile Context context;

    public static PluginBuilder getPlugin() {
        PluginBuilder builder = new PluginBuilder();
        builder.start(new Function1<PluginScope, Unit>() {
            @Override public Unit invoke(PluginScope scope) {
                scope.withAppContext(new Function1<Context, Unit>() {
                    @Override public Unit invoke(Context value) {
                        context = value;
                        return Unit.INSTANCE;
                    }
                });
                // Both run on a background thread. Arguments: uri, then the upload limit in bytes.
                scope.getBridge().registerAsyncMethod("zeno.audio-shrink.size", new Method() {
                    @Override Object run(List<?> args) throws Exception { return (double) Converter.size(context, (String) args.get(0)); }
                });
                scope.getBridge().registerAsyncMethod("zeno.audio-shrink.convert", new Method() {
                    @Override Object run(List<?> args) throws Exception { return Converter.convert(context, (String) args.get(0), ((Number) args.get(1)).longValue()); }
                });
                return Unit.INSTANCE;
            }
        });
        return builder;
    }

    private abstract static class Method implements Function2<Object, Object, Object> {
        abstract Object run(List<?> args) throws Exception;
        @Override public Object invoke(Object args, Object continuation) {
            try {
                return run((List<?>) args);
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                throw new RuntimeException(e.getMessage(), e);
            }
        }
    }
}
