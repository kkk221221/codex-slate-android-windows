package com.openai.codex.androidtablet.model

sealed interface ComposerInputItem {
    val id: String
    val label: String

    data class Image(
        override val id: String,
        val url: String,
        override val label: String = url,
    ) : ComposerInputItem

    data class LocalImage(
        override val id: String,
        val path: String,
        override val label: String = path,
    ) : ComposerInputItem

    data class Skill(
        override val id: String,
        val name: String,
        val path: String,
        override val label: String = name,
    ) : ComposerInputItem

    data class Mention(
        override val id: String,
        val name: String,
        val path: String,
        override val label: String = name,
    ) : ComposerInputItem
}
