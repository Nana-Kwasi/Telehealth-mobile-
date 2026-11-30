import { requireOptionalNativeModule } from "expo-modules-core";

// Android: the "Hi Nessa" listener. On iOS the same functions live in VoiceIo.
export default requireOptionalNativeModule("NessaWake");
