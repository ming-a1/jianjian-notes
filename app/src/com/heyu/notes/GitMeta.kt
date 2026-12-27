package com.heyu.notes

import android.content.Context
import android.os.Handler
import android.os.Looper
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** 仓库元信息：描述 / stars / 语言 */
data class RepoMeta(val description: String, val stars: Int, val language: String)

/** 联网抓取 Git 仓库信息（带 24 小时缓存；失败返回 null，由调用方回退成普通链接） */
object GitMeta {

    private const val TTL = 24L * 60 * 60 * 1000
    private const val PREFS = "gitmeta"

    private fun key(g: GitLinkInfo) = g.host + ":" + g.owner + "/" + g.repo

    fun cached(ctx: Context, g: GitLinkInfo): RepoMeta? {
        return try {
            val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(key(g), null) ?: return null
            val m = Json.obj(Json.parse(raw))
            if (System.currentTimeMillis() - Json.num(m, "t", 0L) > TTL) return null
            RepoMeta(Json.str(m, "description", ""), Json.num(m, "stars", 0L).toInt(), Json.str(m, "language", ""))
        } catch (e: Exception) {
            null
        }
    }

    private fun save(ctx: Context, g: GitLinkInfo, meta: RepoMeta) {
        try {
            val m = linkedMapOf(
                "t" to System.currentTimeMillis(),
                "description" to meta.description,
                "stars" to meta.stars,
                "language" to meta.language
            )
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString(key(g), Json.stringify(m)).apply()
        } catch (e: Exception) { }
    }

    /** 回调在主线程；失败回调 null */
    fun fetch(ctx: Context, g: GitLinkInfo, cb: (RepoMeta?) -> Unit) {
        Thread {
            var meta = cached(ctx, g)
            if (meta == null) {
                meta = request(g)
                if (meta != null) save(ctx, g, meta)
            }
            Handler(Looper.getMainLooper()).post { cb(meta) }
        }.start()
    }

    private fun enc(s: String): String = try {
        URLEncoder.encode(s, "UTF-8")
    } catch (e: Exception) {
        s
    }

    private fun request(g: GitLinkInfo): RepoMeta? {
        var conn: HttpURLConnection? = null
        return try {
            val (url, accept) = when (g.host) {
                "github.com" -> "https://api.github.com/repos/${enc(g.owner)}/${enc(g.repo)}" to "application/vnd.github+json"
                "gitlab.com" -> "https://gitlab.com/api/v4/projects/${enc(g.owner + "/" + g.repo)}" to "application/json"
                "gitee.com" -> "https://gitee.com/api/v5/repos/${enc(g.owner)}/${enc(g.repo)}" to "application/json"
                "bitbucket.org" -> "https://api.bitbucket.org/2.0/repositories/${enc(g.owner)}/${enc(g.repo)}" to "application/json"
                else -> "https://codeberg.org/api/v1/repos/${enc(g.owner)}/${enc(g.repo)}" to "application/json"
            }
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 5000
                readTimeout = 5000
                requestMethod = "GET"
                setRequestProperty("Accept", accept)
                setRequestProperty("User-Agent", "JianjianNotes/${BuildConfigVars.VERSION_NAME} (Android)")
            }
            if (conn.responseCode !in 200..299) return null
            val text = conn.inputStream.bufferedReader().use { it.readText() }
            val m = Json.obj(Json.parse(text))
            val desc = Json.str(m, "description", "")
            val lang = Json.str(m, "language", "")
            val stars = when (g.host) {
                "github.com", "gitee.com" -> Json.num(m, "stargazers_count", 0L).toInt()
                "gitlab.com" -> Json.num(m, "star_count", 0L).toInt()
                "codeberg.org" -> Json.num(m, "stars_count", 0L).toInt()
                else -> 0
            }
            RepoMeta(desc, stars, lang)
        } catch (e: Exception) {
            null
        } finally {
            try { conn?.disconnect() } catch (e: Exception) { }
        }
    }

    fun fmtStars(n: Int): String = when {
        n < 1000 -> n.toString()
        n < 1000000 -> {
            val v = Math.round(n / 100.0) / 10.0
            if (v == v.toLong().toDouble()) "${v.toLong()}k" else "${v}k"
        }
        else -> {
            val v = Math.round(n / 100000.0) / 10.0
            if (v == v.toLong().toDouble()) "${v.toLong()}m" else "${v}m"
        }
    }

    fun metaText(g: GitLinkInfo, meta: RepoMeta?): String {
        val sb = StringBuilder(g.hostLabel)
        if (meta != null) {
            if (meta.stars > 0) sb.append(" · ★ ").append(fmtStars(meta.stars))
            if (meta.language.isNotBlank()) sb.append(" · ").append(meta.language)
        }
        return sb.toString()
    }
}
