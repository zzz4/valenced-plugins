package app.valenced.plugins;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;
public final class PluginBuilder {
    public Function1<? super PluginScope, Unit> startBlock, stopBlock;
    public void start(Function1<? super PluginScope, Unit> block) { startBlock = block; }
    public void stop(Function1<? super PluginScope, Unit> block) { stopBlock = block; }
}
