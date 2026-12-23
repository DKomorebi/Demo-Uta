package cn.anistart.uta

import okhttp3.*
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class SessionTest {
    @Test
    fun originAndSessionSurviveReopening() {
        var saved: String? = null
        val transport =
            http
                .newBuilder()
                .addInterceptor { chain ->
                    val request = chain.request()
                    assertEquals("uta.anistart.cn", request.url.host)
                    if (request.method != "GET") assertEquals(HOST, request.header("Origin"))
                    val reply =
                        Response.Builder()
                            .protocol(Protocol.HTTP_1_1)
                            .request(request)
                            .code(200)
                            .message("OK")
                    if (request.url.encodedPath == "/api/auth/login") {
                        reply
                            .addHeader("Set-Cookie", "utabi_session=test; Path=/; Secure; HttpOnly")
                            .addHeader("Set-Cookie", "other=1; Path=/")
                    } else assertEquals("utabi_session=test", request.header("Cookie"))
                    reply.body("""{"user":{"id":9}}""".toResponseBody()).build()
                }
                .build()
        fun fresh() = SessionClient({ saved }, { saved = it }, transport)
        fresh().send("auth/login", JSONObject(), "POST")
        assertEquals(9, fresh().send("auth/me", null, "GET").getJSONObject("user").getInt("id"))
        fresh().send("favorites", JSONObject(), "POST")
        fresh().send("favorites?songId=1", null, "DELETE")
        fresh().send("auth/logout", JSONObject(), "POST")
        assertNull(saved)
    }

    @Test
    fun liveEmptyFormReachesValidation() {
        org.junit.Assume.assumeTrue(System.getenv("UTA_CHECK_LOGIN") == "1")
        val err =
            runCatching { SessionClient({ null }, {}).send("auth/login", JSONObject(), "POST") }
                .exceptionOrNull()
        assertEquals("请输入账号与密码", err?.message)
    }
}
