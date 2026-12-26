package app.valenced.bridge;
import kotlin.jvm.functions.Function2;
/** A Kotlin suspend function is a Function2 whose second argument is the continuation. */
public interface ValencedBridge { void registerAsyncMethod(String name, Function2 handler); }
