// Android 与 JDK 共用 JNI 入口，此桥接层不链接 C 运行库。
#include <jni.h>
extern int node_start(int, char **) __asm__("_ZN4node5StartEiPPc");

JNIEXPORT jint JNICALL Java_cn_anistart_uta_MainActivity_boot(JNIEnv *env, jclass klass, jstring js, jstring home, jstring ready) {
    // libuv 要求 argv 指向连续且可写的内存。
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
