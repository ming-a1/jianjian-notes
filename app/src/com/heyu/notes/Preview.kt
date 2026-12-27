package com.heyu.notes

import android.content.Context
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.text.method.LinkMovementMethod
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

/** 把 Markdown 块渲染成原生 View（编辑器的预览页） */
object Preview {

    fun render(ctx: Context, container: LinearLayout, markdown: String, p: Palette, baseSize: Float = 16f) {
        container.removeAllViews()
        val blocks = try { Md.parse(markdown) } catch (e: Exception) { emptyList() }
        if (blocks.isEmpty()) {
            container.addView(Ui.textView(ctx, "（空白笔记）", baseSize, p.text3), marginParams(ctx, 0, 12))
            return
        }
        blocks.forEach { container.addView(viewFor(ctx, it, p, baseSize)) }
    }

    private fun marginParams(ctx: Context, top: Int, bottom: Int): LinearLayout.LayoutParams {
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.topMargin = Ui.dp(ctx, top.toFloat())
        lp.bottomMargin = Ui.dp(ctx, bottom.toFloat())
        return lp
    }

    fun viewFor(ctx: Context, b: Block, p: Palette, baseSize: Float): View = when (b) {
        is Block.Heading -> headingView(ctx, b, p, baseSize)
        is Block.Para -> paraView(ctx, b, p, baseSize)
        is Block.Code -> codeView(ctx, b.lang, b.code, p, baseSize)
        is Block.Quote -> quoteView(ctx, b, p, baseSize)
        is Block.Bullets -> listView(ctx, b, p, baseSize)
        is Block.Table -> tableView(ctx, b, p, baseSize)
        is Block.Html -> codeView(ctx, "html", b.text, p, baseSize)
        Block.Hr -> hrView(ctx, p)
    }

    private fun headingView(ctx: Context, b: Block.Heading, p: Palette, base: Float): TextView {
        val sizes = floatArrayOf(24f, 20.5f, 18f, 16.5f, 15.5f, 15f)
        val size = sizes[(b.level - 1).coerceIn(0, 5)] * (base / 16f)
        val tv = Ui.textView(ctx, Md.text(ctx, b.inl, b.text, p, size, p.text), size, p.text)
        tv.setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        tv.setLineSpacing(0f, 1.3f)
        return tv.apply { layoutParams = marginParams(ctx, if (b.level <= 2) 16 else 12, 4) }
    }

    private fun paraView(ctx: Context, b: Block.Para, p: Palette, base: Float): View {
        val single = b.inl.singleOrNull()
        if (single is Inl.Link) {
            val gl = GitLink.parse(single.url)
            if (gl != null) return gitPlaceholder(ctx, single, gl, p, base)
            if (single.url.startsWith("http://") || single.url.startsWith("https://")) {
                return sitePlaceholder(ctx, single, p, base)
            }
        }
        val img = single as? Inl.Img
        if (img != null) {
            val maxW = ctx.resources.displayMetrics.widthPixels - Ui.dp(ctx, 56f)
            val bmp = ImageStore.bitmap(ctx, img.src, maxW)
            if (bmp != null) {
                val iv = ImageView(ctx)
                iv.setImageBitmap(bmp)
                iv.adjustViewBounds = true
                iv.scaleType = ImageView.ScaleType.FIT_CENTER
                iv.layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
                )
                return iv
            }
        }
        val tv = Ui.textView(ctx, Md.text(ctx, b.inl, b.text, p, base, p.text), base, p.text)
        tv.setLineSpacing(Ui.dp(ctx, 4f).toFloat(), 1.55f)
        tv.movementMethod = LinkMovementMethod.getInstance()
        tv.layoutParams = marginParams(ctx, 5, 5)
        return tv
    }

    /** 先显示普通可点链接；联网抓到仓库信息后替换成卡片，抓取失败则保留链接 */
    private fun gitPlaceholder(ctx: Context, link: Inl.Link, g: GitLinkInfo, p: Palette, base: Float): View {
        val tv = Ui.textView(ctx, Md.render(ctx, listOf(link), p, base, p.text), base, p.text)
        tv.setLineSpacing(Ui.dp(ctx, 4f).toFloat(), 1.55f)
        tv.movementMethod = LinkMovementMethod.getInstance()
        tv.layoutParams = marginParams(ctx, 5, 5)
        GitMeta.fetch(ctx, g) { meta ->
            if (meta == null) return@fetch
            val parent = tv.parent as? ViewGroup ?: return@fetch
            val idx = parent.indexOfChild(tv)
            if (idx < 0) return@fetch
            val card = gitCard(ctx, g, meta, p)
            parent.removeViewAt(idx)
            parent.addView(card, idx)
        }
        return tv
    }

    /** 普通网站链接：先显示可点链接，联网抓到标题/描述后替换成卡片；失败保留链接 */
    private fun sitePlaceholder(ctx: Context, link: Inl.Link, p: Palette, base: Float): View {
        val tv = Ui.textView(ctx, Md.render(ctx, listOf(link), p, base, p.text), base, p.text)
        tv.setLineSpacing(Ui.dp(ctx, 4f).toFloat(), 1.55f)
        tv.movementMethod = LinkMovementMethod.getInstance()
        tv.layoutParams = marginParams(ctx, 5, 5)
        SiteFetcher.fetch(ctx, link.url) { meta ->
            if (meta == null) return@fetch
            val parent = tv.parent as? ViewGroup ?: return@fetch
            val idx = parent.indexOfChild(tv)
            if (idx < 0) return@fetch
            val card = siteCard(ctx, link.url, meta, p)
            parent.removeViewAt(idx)
            parent.addView(card, idx)
        }
        return tv
    }

    private fun siteCard(ctx: Context, url: String, meta: SiteMeta, p: Palette): View {
        val row = LinearLayout(ctx)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.setPadding(Ui.dp(ctx, 12f), Ui.dp(ctx, 10f), Ui.dp(ctx, 12f), Ui.dp(ctx, 10f))
        row.background = Ui.ripple(
            Ui.rounded(p.bg2, 10, ctx, p.border, 1),
            Theme.alpha(p.accent, 0.10f)
        )
        row.isClickable = true
        row.setOnClickListener { SiteFetcher.open(ctx, url) }

        val badge = Ui.textView(ctx, SiteFetcher.badge(meta), 12f, p.accent)
        badge.setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        badge.gravity = Gravity.CENTER
        badge.background = Ui.rounded(p.accentSoft, 8, ctx)
        row.addView(badge, LinearLayout.LayoutParams(Ui.dp(ctx, 34f), Ui.dp(ctx, 34f)))

        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(Ui.dp(ctx, 12f), 0, Ui.dp(ctx, 8f), 0)
        val title = Ui.textView(ctx, meta.title, 14f, p.text)
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        title.maxLines = 1
        title.ellipsize = android.text.TextUtils.TruncateAt.END
        col.addView(title)
        col.addView(Ui.hint(ctx, meta.host, p, 11.5f))
        if (meta.description.isNotBlank()) {
            val desc = Ui.textView(ctx, meta.description, 11.5f, p.text2)
            desc.maxLines = 2
            desc.ellipsize = android.text.TextUtils.TruncateAt.END
            desc.setLineSpacing(Ui.dp(ctx, 2f).toFloat(), 1.4f)
            desc.setPadding(0, Ui.dp(ctx, 3f), 0, 0)
            col.addView(desc)
        }
        row.addView(col, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))

        val arrow = Ui.textView(ctx, "↗", 16f, p.text3)
        row.addView(arrow)

        row.layoutParams = marginParams(ctx, 6, 6)
        return row
    }

    /** Git 仓库链接 → 卡片（带仓库描述 / stars / 语言） */
    private fun gitCard(ctx: Context, g: GitLinkInfo, meta: RepoMeta, p: Palette): View {
        val row = LinearLayout(ctx)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.setPadding(Ui.dp(ctx, 12f), Ui.dp(ctx, 10f), Ui.dp(ctx, 12f), Ui.dp(ctx, 10f))
        row.background = Ui.ripple(
            Ui.rounded(p.bg2, 10, ctx, p.border, 1),
            Theme.alpha(p.accent, 0.10f)
        )
        row.isClickable = true
        row.setOnClickListener { GitLink.open(ctx, g.url) }

        val badge = Ui.textView(ctx, g.badge, 11f, p.accent)
        badge.setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        badge.gravity = Gravity.CENTER
        badge.background = Ui.rounded(p.accentSoft, 8, ctx)
        row.addView(badge, LinearLayout.LayoutParams(Ui.dp(ctx, 34f), Ui.dp(ctx, 34f)))

        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(Ui.dp(ctx, 12f), 0, Ui.dp(ctx, 8f), 0)
        val name = Ui.textView(ctx, g.name, 14f, p.text)
        name.setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        name.maxLines = 1
        name.ellipsize = android.text.TextUtils.TruncateAt.END
        col.addView(name)
        col.addView(Ui.hint(ctx, GitMeta.metaText(g, meta), p, 11.5f))
        if (meta.description.isNotBlank()) {
            val desc = Ui.textView(ctx, meta.description, 11.5f, p.text2)
            desc.maxLines = 2
            desc.ellipsize = android.text.TextUtils.TruncateAt.END
            desc.setLineSpacing(Ui.dp(ctx, 2f).toFloat(), 1.4f)
            desc.setPadding(0, Ui.dp(ctx, 3f), 0, 0)
            col.addView(desc)
        }
        row.addView(col, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))

        val arrow = Ui.textView(ctx, "↗", 16f, p.text3)
        row.addView(arrow)

        row.layoutParams = marginParams(ctx, 6, 6)
        return row
    }

    private fun codeView(ctx: Context, lang: String, code: String, p: Palette, base: Float): View {
        val card = LinearLayout(ctx)
        card.orientation = LinearLayout.VERTICAL
        card.background = Ui.rounded(p.codeBg, 10, ctx, p.border, 1)

        val header = LinearLayout(ctx)
        header.orientation = LinearLayout.HORIZONTAL
        header.gravity = Gravity.CENTER_VERTICAL
        header.setPadding(Ui.dp(ctx, 10f), Ui.dp(ctx, 5f), Ui.dp(ctx, 6f), Ui.dp(ctx, 5f))
        header.background = Ui.rounded(p.bg2, 10, ctx)

        val label = Ui.textView(ctx, if (lang.isBlank()) "代码" else lang, 10.5f, p.text3)
        label.typeface = Typeface.MONOSPACE
        header.addView(label)
        val lineCount = code.count { it == '\n' } + 1
        header.addView(Ui.hint(ctx, " · $lineCount 行", p, 10.5f))
        header.addView(View(ctx), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))

        fun tool(text: String, onClick: () -> Unit): TextView {
            val tv = Ui.textView(ctx, text, 10.5f, p.text2)
            tv.setPadding(Ui.dp(ctx, 8f), Ui.dp(ctx, 3f), Ui.dp(ctx, 8f), Ui.dp(ctx, 3f))
            tv.isClickable = true
            tv.setOnClickListener { onClick() }
            return tv
        }

        header.addView(tool("复制") { CodeTools.copy(ctx, code) })
        header.addView(tool("下载") { CodeTools.save(ctx, code, CodeTools.fileName(lang)) })
        header.addView(tool("分享") { CodeTools.share(ctx, lang, code) })
        header.addView(tool("放大") { CodeTools.fullscreen(ctx, lang, code, p) })

        val body = LinearLayout(ctx)
        body.orientation = LinearLayout.VERTICAL
        body.setPadding(Ui.dp(ctx, 12f), Ui.dp(ctx, 10f), Ui.dp(ctx, 12f), Ui.dp(ctx, 10f))
        val tv = Ui.textView(ctx, CodeHighlight.render(lang, code, p), base - 2f, p.text)
        tv.typeface = Typeface.MONOSPACE
        tv.setLineSpacing(Ui.dp(ctx, 2f).toFloat(), 1.35f)
        tv.setTextIsSelectable(true)
        body.addView(tv)

        var collapsed = lineCount > 24
        val toggle = tool(if (collapsed) "展开" else "折叠") {
            collapsed = !collapsed
            body.visibility = if (collapsed) View.GONE else View.VISIBLE
            (header.getChildAt(header.childCount - 1) as TextView).text = if (collapsed) "展开" else "折叠"
        }
        header.addView(toggle)

        body.visibility = if (collapsed) View.GONE else View.VISIBLE

        card.tag = "code-card"
        card.addView(header, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        card.addView(body, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        card.layoutParams = marginParams(ctx, 8, 8)
        return card
    }

    private fun quoteView(ctx: Context, b: Block.Quote, p: Palette, base: Float): View {
        val row = LinearLayout(ctx)
        row.orientation = LinearLayout.HORIZONTAL
        val bar = View(ctx)
        bar.setBackgroundColor(p.accent)
        row.addView(bar, LinearLayout.LayoutParams(Ui.dp(ctx, 3f), ViewGroup.LayoutParams.MATCH_PARENT))
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(Ui.dp(ctx, 12f), Ui.dp(ctx, 6f), Ui.dp(ctx, 8f), Ui.dp(ctx, 6f))
        if (b.blocks.isNotEmpty()) {
            b.blocks.forEach { col.addView(viewFor(ctx, it, p, base - 0.5f)) }
        } else {
            val tv = Ui.textView(ctx, Md.spans(ctx, b.text, p, base - 0.5f, p.text2), base - 0.5f, p.text2)
            tv.setLineSpacing(Ui.dp(ctx, 3f).toFloat(), 1.5f)
            col.addView(tv)
        }
        row.addView(col, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        row.background = Ui.rounded(p.bg2, 8, ctx)
        row.layoutParams = marginParams(ctx, 8, 8)
        return row
    }

    private fun listView(ctx: Context, b: Block.Bullets, p: Palette, base: Float): View {
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        b.items.forEach { item ->
            val row = LinearLayout(ctx)
            row.orientation = LinearLayout.HORIZONTAL
            row.gravity = Gravity.TOP
            val indent = Ui.dp(ctx, (10 + item.level * 18).toFloat())
            val marker = TextView(ctx)
            marker.setTextSize(TypedValue.COMPLEX_UNIT_SP, base - 1f)
            marker.setTextColor(if (item.checked == true) p.accent else p.text2)
            val m = when {
                item.checked == true -> "☑"
                item.checked == false -> "☐"
                b.ordered -> "${item.number}."
                else -> "•"
            }
            marker.text = m
            marker.setPadding(0, 0, Ui.dp(ctx, 8f), 0)
            marker.minWidth = Ui.dp(ctx, if (b.ordered) 22f else 16f)
            row.setPadding(indent, Ui.dp(ctx, 2f), 0, Ui.dp(ctx, 2f))
            row.addView(marker)
            val tv = Ui.textView(ctx, Md.text(ctx, item.inl, item.text, p, base, p.text), base, p.text)
            tv.setLineSpacing(Ui.dp(ctx, 3f).toFloat(), 1.5f)
            tv.movementMethod = LinkMovementMethod.getInstance()
            row.addView(tv, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            col.addView(row)
        }
        col.layoutParams = marginParams(ctx, 4, 6)
        return col
    }

    private fun tableView(ctx: Context, b: Block.Table, p: Palette, base: Float): View {
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        val rowsInl: List<List<List<Inl>>> = buildList {
            add(b.headerInl)
            addAll(b.rowsInl)
        }
        val rowsText: List<List<String>> = listOf(b.header) + b.rows
        val cols = b.header.size
        rowsText.forEachIndexed { index, cells ->
            val row = LinearLayout(ctx)
            row.orientation = LinearLayout.HORIZONTAL
            for (c in 0 until cols) {
                val inl = rowsInl.getOrNull(index)?.getOrNull(c) ?: emptyList()
                val raw = cells.getOrElse(c) { "" }
                val cell = Ui.textView(ctx, Md.text(ctx, inl, raw, p, base - 2f, p.text), base - 2f, p.text)
                cell.setTypeface(Typeface.DEFAULT, if (index == 0) Typeface.BOLD else Typeface.NORMAL)
                cell.setPadding(Ui.dp(ctx, 10f), Ui.dp(ctx, 7f), Ui.dp(ctx, 10f), Ui.dp(ctx, 7f))
                cell.background = Ui.rounded(if (index == 0) p.bg2 else p.bg, 0, ctx, p.border, 1)
                row.addView(cell, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            }
            col.addView(row)
        }
        col.layoutParams = marginParams(ctx, 8, 8)
        return col
    }

    private fun hrView(ctx: Context, p: Palette): View {
        val v = View(ctx)
        v.setBackgroundColor(p.border)
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(ctx, 1f))
        lp.topMargin = Ui.dp(ctx, 14f)
        lp.bottomMargin = Ui.dp(ctx, 14f)
        v.layoutParams = lp
        return v
    }
}
