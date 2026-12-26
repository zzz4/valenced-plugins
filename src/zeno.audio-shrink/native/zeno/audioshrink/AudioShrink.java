package zeno.audioshrink;

import android.content.Context;
import app.valenced.plugins.PluginBuilder;
import app.valenced.plugins.PluginScope;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;
import kotlin.jvm.functions.Function2;

/** Entry point: Valenced takes the PluginBuilder this class exposes. */
public final class AudioShrink {
    private static volatile Context context;
    private static final Map<String, Job> jobs = new ConcurrentHashMap<>();

    static final class Job {
        volatile long total; // samples at 48 kHz, 0 when unknown
        final AtomicLong encoded = new AtomicLong();
        volatile boolean cancelled;

        double progress() { return total == 0 ? 0 : Math.min(1, encoded.get() / (double) total); }
    }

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
                // All run on background threads. A job is an id chosen by the script, to follow or cancel a conversion.
                scope.getBridge().registerAsyncMethod("zeno.audio-shrink.info", new Method() {
                    @Override Object run(List<?> args) throws Exception { return Converter.info(context, (String) args.get(0)); }
                });
                scope.getBridge().registerAsyncMethod("zeno.audio-shrink.convert", new Method() {
                    @Override Object run(List<?> args) throws Exception {
                        Job job = new Job();
                        String id = (String) args.get(2);
                        jobs.put(id, job);
                        try {
                            return Converter.convert(context, (String) args.get(0), ((Number) args.get(1)).longValue(), job);
                        } finally {
                            jobs.remove(id);
                        }
                    }
                });
                scope.getBridge().registerAsyncMethod("zeno.audio-shrink.progress", new Method() {
                    @Override Object run(List<?> args) {
                        Job job = jobs.get((String) args.get(0));
                        return job == null ? 0d : job.progress();
                    }
                });
                scope.getBridge().registerAsyncMethod("zeno.audio-shrink.cancel", new Method() {
                    @Override Object run(List<?> args) {
                        Job job = jobs.get((String) args.get(0));
                        if (job != null) job.cancelled = true;
                        return null;
                    }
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
