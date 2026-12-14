// Android JNI uses the same entry points as the JDK. No C runtime is linked into this bridge.
#include <jni.h>
extern int node_start(int, char **) __asm__("_ZN4node5StartEiPPc");

JNIEXPORT jint JNICALL Java_cn_anistart_uta_MainActivity_boot(JNIEnv *env, jclass klass, jstring js, jstring home, jstring ready) {
    // libuv expects contiguous, writable argv storage.
    static char args[8192] = "node";
    int pos = 5;
    char *argv[] = {args, 0, 0, 0, 0};
    jstring values[] = {js, home, ready};
    for (int i = 0; i < 3; i++) {
        int n = (*env)->GetStringUTFLength(env, values[i]);
        if (pos + n + 1 > sizeof(args)) return -1;
        argv[i + 1] = args + pos;
        (*env)->GetStringUTFRegion(env, values[i], 0, (*env)->GetStringLength(env, values[i]), argv[i + 1]);
        pos += n;
        args[pos++] = 0;
    }
    return node_start(4, argv);
}
