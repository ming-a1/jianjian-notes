package com.heyu.notes

import android.content.Context
import android.content.Intent
import android.net.Uri

/** Git 仓库链接识别：GitHub / GitLab / Gitee / Bitbucket / Codeberg */
data class GitLinkInfo(
    val host: String,
    val owner: String,
    val repo: String,
    val url: String
) {
    val name: String get() = "$owner/$repo"
    val hostLabel: String get() = GitLink.label(host)
    val badge: String get() = GitLink.badge(host)
}

object GitLink {

    private const val HOSTS = "github\\.com|gitlab\\.com|gitee\\.com|bitbucket\\.org|codeberg\\.org"

    private val URL_RE = Regex(
        "^(?:https?://|git://)?(?:www\\.)?($HOSTS)/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\\.git)?/?$",
        RegexOption.IGNORE_CASE
    )
    private val SSH_RE = Regex(
        "^git@($HOSTS):([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\\.git)?$",
        RegexOption.IGNORE_CASE
    )

    fun parse(raw: String): GitLinkInfo? {
        var s = raw.trim()
        if (s.isEmpty()) return null
        // 去掉 ?query / #fragment
        s = s.substringBefore('?').substringBefore('#')
        SSH_RE.matchEntire(s)?.let { m ->
            val host = m.groupValues[1].lowercase()
            val owner = m.groupValues[2]
            val repo = m.groupValues[3]
            return GitLinkInfo(host, owner, repo, "https://$host/$owner/$repo")
        }
        URL_RE.matchEntire(s)?.let { m ->
            val host = m.groupValues[1].lowercase()
            val owner = m.groupValues[2]
            val repo = m.groupValues[3]
            return GitLinkInfo(host, owner, repo, "https://$host/$owner/$repo")
        }
        return null
    }

    fun label(host: String): String = when (host) {
        "github.com" -> "GitHub"
        "gitlab.com" -> "GitLab"
        "gitee.com" -> "Gitee"
        "bitbucket.org" -> "Bitbucket"
        "codeberg.org" -> "Codeberg"
        else -> host
    }

    fun badge(host: String): String = when (host) {
        "github.com" -> "GH"
        "gitlab.com" -> "GL"
        "gitee.com" -> "GE"
        "bitbucket.org" -> "BB"
        "codeberg.org" -> "CB"
        else -> "GIT"
    }

    fun open(ctx: Context, url: String) {
        try {
            ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) { }
    }
}
