package com.heyu.notes

import android.content.Context
import android.os.Handler
import android.os.Looper
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.Charset
import java.util.regex.Pattern

/** 普通网站元信息：标题 / 描述 / 域名 */
data class SiteMeta(val title: String, val description: String, val host: String)

/** 联网抓取网页标题和描述（OpenGraph / description / title），失败返回 null，由调用方回退成普通链接 */
object SiteFetcher {

    private const val TTL = 24L * 60 * 60 * 1000
    private const val PREFS = "sitemeta"
    private const val MAX_BYTES = 512 * 1024

    private fun key(url: String) = url.trim()

    private fun cachePrefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun cached(ctx: Context, url: String): SiteMeta? {
        return try {
            val raw = cachePrefs(ctx).getString(key(url), null) ?: return null
            val m = Json.obj(Json.parse(raw))
            if (System.currentTimeMillis() - Json.num(m, "t", 0L) > TTL) return null
            SiteMeta(Json.str(m, "title", ""), Json.str(m, "description", ""), Json.str(m, "host", ""))
        } catch (e: Exception) {
            null
        }
    }

    private fun save(ctx: Context, url: String, meta: SiteMeta) {
        try {
            val m = linkedMapOf(
                "t" to System.currentTimeMillis(),
                "title" to meta.title,
                "description" to meta.description,
                "host" to meta.host
            )
            cachePrefs(ctx).edit().putString(key(url), Json.stringify(m)).apply()
        } catch (e: Exception) { }
    }

    /** 回调在主线程；失败回调 null */
    fun fetch(ctx: Context, url: String, cb: (SiteMeta?) -> Unit) {
        Thread {
            var meta = cached(ctx, url)
            if (meta == null) {
                meta = request(url)
                if (meta != null) save(ctx, url, meta)
            }
            Handler(Looper.getMainLooper()).post { cb(meta) }
        }.start()
    }

    fun hostOf(url: String): String = try {
        URL(url).host.removePrefix("www.")
    } catch (e: Exception) {
        url
    }

    private fun request(rawUrl: String): SiteMeta? {
        var conn: HttpURLConnection? = null
        try {
            val u = URL(rawUrl)
            val proto = u.protocol.lowercase()
            if (proto != "http" && proto != "https") return null
            var current = u
            var redirects = 0
            while (redirects <= 4) {
                conn = (current.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 5000
                    readTimeout = 5000
                    instanceFollowRedirects = false
                    requestMethod = "GET"
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) JianjianNotes/" + BuildConfigVars.VERSION_NAME)
                    setRequestProperty("Accept", "text/html,application/xhtml+xml")
                }
                val code = conn.responseCode
                if (code in 300..399) {
                    val loc = conn.getHeaderField("Location")
                    conn.disconnect()
                    if (loc.isNullOrBlank()) return null
                    current = URL(current, loc)
                    redirects++
                    continue
                }
                if (code !in 200..299) { conn.disconnect(); return null }
                val contentType = conn.contentType ?: ""
                if (contentType.isNotBlank() && !contentType.contains("html", ignoreCase = true)) {
                    conn.disconnect(); return null
                }
                val charset = Charset.forName(charsetOf(contentType))
                val bytes = readLimited(conn.inputStream, MAX_BYTES)
                val html = String(bytes, charset)
                val host = current.host.removePrefix("www.")
                return parseHtml(html, host)
            }
            return null
        } catch (e: Exception) {
            return null
        } finally {
            try { conn?.disconnect() } catch (e: Exception) { }
        }
    }

    private fun readLimited(input: java.io.InputStream, max: Int): ByteArray {
        return input.use { ins ->
            val out = java.io.ByteArrayOutputStream()
            val buf = ByteArray(8192)
            var total = 0
            while (true) {
                val n = ins.read(buf)
                if (n <= 0) break
                val remain = max - total
                if (remain <= 0) break
                val take = minOf(n, remain)
                out.write(buf, 0, take)
                total += take
            }
            out.toByteArray()
        }
    }

    private fun charsetOf(contentType: String): String {
        val m = Regex("charset=([\\w-]+)", RegexOption.IGNORE_CASE).find(contentType)
        val name = m?.groupValues?.get(1) ?: "UTF-8"
        return try {
            if (Charset.isSupported(name)) name else "UTF-8"
        } catch (e: Exception) {
            "UTF-8"
        }
    }

    private val META_TAG = Pattern.compile("<meta\\b[^>]*>", Pattern.CASE_INSENSITIVE or Pattern.DOTALL)
    private val ATTR = Pattern.compile("([a-zA-Z:-]+)\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))")
    private val TITLE_TAG = Pattern.compile("<title[^>]*>(.*?)</title>", Pattern.CASE_INSENSITIVE or Pattern.DOTALL)

    private fun parseHtml(html: String, host: String): SiteMeta? {
        var title = ""
        var desc = ""
        val matcher = META_TAG.matcher(html)
        while (matcher.find()) {
            val tag = matcher.group() ?: continue
            val attrs = HashMap<String, String>()
            val am = ATTR.matcher(tag)
            while (am.find()) {
                val name = am.group(1).lowercase()
                val value = am.group(3) ?: am.group(4) ?: am.group(5) ?: ""
                attrs[name] = value
            }
            val content = attrs["content"] ?: continue
            val prop = (attrs["property"] ?: attrs["name"] ?: "").lowercase()
            if (title.isEmpty() && (prop == "og:title" || prop == "twitter:title")) title = clean(content)
            if (desc.isEmpty() && (prop == "og:description" || prop == "description" || prop == "twitter:description")) {
                desc = clean(content)
            }
        }
        if (title.isEmpty()) {
            val tm = TITLE_TAG.matcher(html)
            if (tm.find()) title = clean(tm.group(1) ?: "")
        }
        if (title.isEmpty() && desc.isEmpty()) return null
        if (title.isEmpty()) title = host
        return SiteMeta(title.take(160), desc.take(300), host)
    }

    private fun clean(s: String): String {
        var v = s
        v = v.replace(Regex("(?i)<[^>]+>"), " ")
        v = decodeEntities(v)
        v = v.replace(Regex("\\s+"), " ").trim()
        return v
    }

    private fun decodeEntities(s: String): String {
        var v = s
        v = v.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
            .replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'").replace("&nbsp;", " ")
        v = Regex("&#x([0-9a-fA-F]+);").replace(v) { m ->
            try { String(Character.toChars(m.groupValues[1].toInt(16))) } catch (e: Exception) { m.value }
        }
        v = Regex("&#(\\d+);").replace(v) { m ->
            try { String(Character.toChars(m.groupValues[1].toInt())) } catch (e: Exception) { m.value }
        }
        return v
    }

    fun open(ctx: Context, url: String) = GitLink.open(ctx, url)

    fun badge(meta: SiteMeta): String {
        val c = meta.host.firstOrNull()
        return if (c != null && c.isLetter()) c.uppercaseChar().toString() else "W"
    }
}
