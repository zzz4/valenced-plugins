package app.valenced.bridge;
import java.util.List;
import kotlin.jvm.functions.Function1;
public interface ValencedBridge { void registerMethod(String name, Function1<? super List<? extends Object>, ? extends Object> handler); }
