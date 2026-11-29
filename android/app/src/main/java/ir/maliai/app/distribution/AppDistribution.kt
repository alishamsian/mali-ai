package ir.maliai.app.distribution

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.uimanager.ViewManager
import ir.maliai.app.BuildConfig

/** The channel is part of the signed APK, independent of Metro's environment cache. */
class AppDistributionModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "AppDistribution"

    override fun getConstants(): Map<String, Any> = mapOf(
        "channel" to BuildConfig.DISTRIBUTION_CHANNEL,
    )
}

class DistributionPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(AppDistributionModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
