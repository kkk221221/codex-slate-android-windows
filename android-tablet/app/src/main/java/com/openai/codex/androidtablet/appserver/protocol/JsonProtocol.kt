package com.openai.codex.androidtablet.appserver.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.jsonPrimitive

private val PrettyJson = Json {
    prettyPrint = true
}

fun textInputPayload(text: String): JsonObject = buildJsonObject {
    put("type", JsonPrimitive("text"))
    put("text", JsonPrimitive(text))
    put("textElements", buildJsonArray {})
}

fun buildInitializeParams(
    clientName: String,
    clientTitle: String,
    version: String,
): JsonObject = buildJsonObject {
    put("protocolVersion", JsonPrimitive("2"))
    put("clientInfo", buildJsonObject {
        put("name", JsonPrimitive(clientName))
        put("title", JsonPrimitive(clientTitle))
        put("version", JsonPrimitive(version))
    })
    put("capabilities", buildJsonObject {
        put("experimentalApi", JsonPrimitive(true))
    })
}

fun jsonPretty(element: JsonElement): String = PrettyJson.encodeToString(JsonElement.serializer(), element)

fun JsonObject.string(name: String): String? = this[name]?.jsonPrimitive?.contentOrNull

fun JsonObject.long(name: String): Long? = this[name]?.jsonPrimitive?.longOrNull

fun JsonObject.int(name: String): Int? = this[name]?.jsonPrimitive?.intOrNull

fun JsonObject.bool(name: String): Boolean? = this[name]?.jsonPrimitive?.booleanOrNull

fun JsonObject.obj(name: String): JsonObject? = this[name] as? JsonObject

fun JsonObject.array(name: String): JsonArray? = this[name] as? JsonArray

fun jsonStringDecision(value: String): JsonElement = JsonPrimitive(value)

fun optionalString(value: String?): JsonElement? = value?.let(::JsonPrimitive)

fun stringList(elements: List<String>): JsonArray = buildJsonArray {
    elements.forEach { add(JsonPrimitive(it)) }
}
