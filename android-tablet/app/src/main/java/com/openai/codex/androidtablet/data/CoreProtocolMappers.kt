package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.appserver.protocol.array
import com.openai.codex.androidtablet.appserver.protocol.bool
import com.openai.codex.androidtablet.appserver.protocol.int
import com.openai.codex.androidtablet.appserver.protocol.long
import com.openai.codex.androidtablet.appserver.protocol.obj
import com.openai.codex.androidtablet.appserver.protocol.string
import com.openai.codex.androidtablet.model.AppUiEntry
import com.openai.codex.androidtablet.model.ComposerInputItem
import com.openai.codex.androidtablet.model.FileSystemEntryUiState
import com.openai.codex.androidtablet.model.FileSystemMetadataUiState
import com.openai.codex.androidtablet.model.FuzzyFileSearchMatch
import com.openai.codex.androidtablet.model.McpResourceContentUiState
import com.openai.codex.androidtablet.model.UserInputOption
import com.openai.codex.androidtablet.model.UserInputPrompt
import com.openai.codex.androidtablet.model.UserInputPromptKind
import com.openai.codex.androidtablet.model.UserInputQuestion
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.util.Base64
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

internal data class CommandExecWireResult(
    val exitCode: Int,
    val stdout: String,
    val stderr: String,
)

internal data class CommandExecOutputDeltaWire(
    val processId: String,
    val stream: String,
    val text: String,
    val capReached: Boolean,
    val decodeError: String? = null,
)

internal data class DynamicToolCallWire(
    val threadId: String?,
    val turnId: String?,
    val callId: String,
    val tool: String,
    val arguments: JsonElement,
)

internal const val ANDROID_EMBEDDED_BROWSER_TOOL_NAME = "embedded_browser"

internal fun buildAndroidDynamicToolSpecs(): JsonArray = buildJsonArray {
    add(buildJsonObject {
        put("name", JsonPrimitive(ANDROID_EMBEDDED_BROWSER_TOOL_NAME))
        put(
            "description",
            JsonPrimitive(
                "Control the built-in Android tablet browser host for state, navigation, external URL handoff, and assistant/user control mode.",
            ),
        )
        put("inputSchema", buildJsonObject {
            put("type", JsonPrimitive("object"))
            put("required", buildJsonArray { add(JsonPrimitive("action")) })
            put("additionalProperties", JsonPrimitive(false))
            put("properties", buildJsonObject {
                put("action", buildJsonObject {
                    put("type", JsonPrimitive("string"))
                    put("enum", buildJsonArray {
                        add(JsonPrimitive("get_state"))
                        add(JsonPrimitive("navigate"))
                        add(JsonPrimitive("open_external"))
                        add(JsonPrimitive("set_control_mode"))
                    })
                })
                put("url", buildJsonObject { put("type", JsonPrimitive("string")) })
                put("mode", buildJsonObject {
                    put("type", JsonPrimitive("string"))
                    put("enum", buildJsonArray {
                        add(JsonPrimitive("assistant"))
                        add(JsonPrimitive("user"))
                    })
                })
            })
        })
    })
    add(buildJsonObject {
        put("name", JsonPrimitive("android.fs.readFile"))
        put("description", JsonPrimitive("Read a UTF-8 text file through app-server fs/readFile. Binary and large files return a disabled reason instead of inline content."))
        put("inputSchema", buildJsonObject {
            put("type", JsonPrimitive("object"))
            put("required", buildJsonArray { add(JsonPrimitive("path")) })
            put("additionalProperties", JsonPrimitive(false))
            put("properties", buildJsonObject {
                put("path", buildJsonObject { put("type", JsonPrimitive("string")) })
            })
        })
    })
    add(buildJsonObject {
        put("name", JsonPrimitive("android.fs.readDirectory"))
        put("description", JsonPrimitive("List a directory through app-server fs/readDirectory for the selected Codex workspace."))
        put("inputSchema", buildJsonObject {
            put("type", JsonPrimitive("object"))
            put("required", buildJsonArray { add(JsonPrimitive("path")) })
            put("additionalProperties", JsonPrimitive(false))
            put("properties", buildJsonObject {
                put("path", buildJsonObject { put("type", JsonPrimitive("string")) })
            })
        })
    })
}

internal fun buildUserInputResponsePayload(
    prompt: UserInputPrompt,
    answers: Map<String, List<String>>,
): JsonObject = when (prompt.kind) {
    UserInputPromptKind.ToolRequest -> buildJsonObject {
        put("answers", buildJsonObject {
            answers.forEach { (id, values) ->
                put(
                    id,
                    buildJsonObject {
                        put("answers", buildJsonArray {
                            values.filter { it.isNotBlank() }.forEach { add(JsonPrimitive(it)) }
                        })
                    },
                )
            }
        })
    }

    UserInputPromptKind.McpElicitationForm -> buildJsonObject {
        put("action", JsonPrimitive("accept"))
        put("content", buildJsonObject {
            answers.forEach { (id, values) ->
                put(id, userInputAnswerToJson(values))
            }
        })
        put("_meta", JsonNull)
    }

    UserInputPromptKind.McpElicitationUrl -> buildJsonObject {
        val accepted = answers.values.flatten().any {
            it.equals("open", ignoreCase = true) ||
                it.equals("accept", ignoreCase = true) ||
                it.equals("Open URL", ignoreCase = true)
        }
        put("action", JsonPrimitive(if (accepted) "accept" else "cancel"))
        put("content", JsonNull)
        put("_meta", JsonNull)
    }
}

internal fun parseMcpElicitationPrompt(
    requestId: String,
    params: JsonObject,
): UserInputPrompt? {
    val serverName = params.string("serverName") ?: "MCP server"
    val mode = params.string("mode") ?: return null
    val message = params.string("message") ?: "MCP server is requesting input."
    return when (mode) {
        "form" -> {
            val requestedSchema = params.obj("requestedSchema")
            val properties = requestedSchema
                ?.obj("properties")
                ?.entries
                .orEmpty()
            val required = requestedSchema
                ?.array("required")
                .orEmpty()
                .mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
                .toSet()
            val questions = properties.map { (name, element) ->
                val schema = element as? JsonObject
                val options = schema?.mcpSchemaOptions().orEmpty()
                UserInputQuestion(
                    id = name,
                    header = schema?.string("title") ?: name,
                    question = listOfNotNull(schema?.string("description"))
                        .ifEmpty { listOf(message) }
                        .joinToString(" / "),
                    options = options,
                    isOther = options.isEmpty(),
                    isSecret = schema?.string("format") == "password",
                    allowsMultiple = schema?.string("type") == "array",
                    required = name in required,
                    defaultValues = schema?.mcpDefaultValues().orEmpty(),
                    validationHints = schema?.mcpValidationHints(required = name in required).orEmpty(),
                    minValues = schema?.int("minItems"),
                    maxValues = schema?.int("maxItems"),
                    minLength = schema?.int("minLength"),
                    maxLength = schema?.int("maxLength"),
                    format = schema?.string("format"),
                )
            }
            UserInputPrompt(
                requestId = requestId,
                threadId = params.string("threadId"),
                turnId = params.string("turnId"),
                title = "MCP elicitation: $serverName",
                description = message,
                kind = UserInputPromptKind.McpElicitationForm,
                questions = questions.ifEmpty {
                    listOf(
                        UserInputQuestion(
                            id = "response",
                            header = serverName,
                            question = message,
                            isOther = true,
                        ),
                    )
                },
            )
        }

        "url" -> UserInputPrompt(
            requestId = requestId,
            threadId = params.string("threadId"),
            turnId = params.string("turnId"),
            title = "MCP URL request: $serverName",
            description = params.string("url"),
            kind = UserInputPromptKind.McpElicitationUrl,
            questions = listOf(
                UserInputQuestion(
                    id = "url",
                    header = serverName,
                    question = message,
                    options = listOf(
                        UserInputOption(label = "Open URL", value = "open"),
                        UserInputOption(label = "Cancel", value = "cancel"),
                    ),
                ),
            ),
        )

        else -> null
    }
}

internal fun buildUnsupportedDynamicToolCallResult(
    requestId: String,
    params: JsonObject,
): JsonObject {
    val tool = params.string("tool") ?: "dynamic tool"
    val callId = params.string("callId") ?: requestId
    return buildDynamicToolTextResult(
        text = "Android client received dynamic tool call '$tool' ($callId), but it is not in the Android dynamic tool allowlist.",
        success = false,
    )
}

internal fun parseDynamicToolCallParams(params: JsonObject): DynamicToolCallWire? {
    val tool = params.string("tool") ?: return null
    val callId = params.string("callId") ?: return null
    return DynamicToolCallWire(
        threadId = params.string("threadId"),
        turnId = params.string("turnId"),
        callId = callId,
        tool = tool,
        arguments = params["arguments"] ?: JsonNull,
    )
}

internal fun buildDynamicToolTextResult(
    text: String,
    success: Boolean,
): JsonObject = buildJsonObject {
    put("success", JsonPrimitive(success))
    put("contentItems", buildJsonArray {
        add(buildJsonObject {
            put("type", JsonPrimitive("inputText"))
            put("text", JsonPrimitive(text))
        })
    })
}

internal fun dynamicToolArgumentsObject(arguments: JsonElement): JsonObject =
    arguments as? JsonObject ?: buildJsonObject {}

internal fun buildTurnInputPayload(
    text: String,
    attachments: List<ComposerInputItem> = emptyList(),
): JsonArray = buildJsonArray {
    val trimmedText = text.trim()
    if (trimmedText.isNotEmpty()) {
        add(textInputPayload(trimmedText))
    }
    attachments.forEach { add(it.toUserInputPayload()) }
}

private fun textInputPayload(text: String): JsonObject = buildJsonObject {
    put("type", JsonPrimitive("text"))
    put("text", JsonPrimitive(text))
    put("textElements", buildJsonArray {})
}

private fun ComposerInputItem.toUserInputPayload(): JsonObject = when (this) {
    is ComposerInputItem.Image -> buildJsonObject {
        put("type", JsonPrimitive("image"))
        put("url", JsonPrimitive(url))
    }

    is ComposerInputItem.LocalImage -> buildJsonObject {
        put("type", JsonPrimitive("localImage"))
        put("path", JsonPrimitive(path))
    }

    is ComposerInputItem.Skill -> buildJsonObject {
        put("type", JsonPrimitive("skill"))
        put("name", JsonPrimitive(name))
        put("path", JsonPrimitive(path))
    }

    is ComposerInputItem.Mention -> buildJsonObject {
        put("type", JsonPrimitive("mention"))
        put("name", JsonPrimitive(name))
        put("path", JsonPrimitive(path))
    }
}

internal fun buildFsReadFileParams(path: String): JsonObject = buildJsonObject {
    put("path", JsonPrimitive(path))
}

internal fun buildFsWriteFileParams(path: String, text: String): JsonObject = buildJsonObject {
    put("path", JsonPrimitive(path))
    put("dataBase64", JsonPrimitive(Base64.getEncoder().encodeToString(text.toByteArray(Charsets.UTF_8))))
}

internal fun buildFsCreateDirectoryParams(path: String, recursive: Boolean = true): JsonObject = buildJsonObject {
    put("path", JsonPrimitive(path))
    put("recursive", JsonPrimitive(recursive))
}

internal fun buildFsGetMetadataParams(path: String): JsonObject = buildJsonObject {
    put("path", JsonPrimitive(path))
}

internal fun buildFsReadDirectoryParams(path: String): JsonObject = buildJsonObject {
    put("path", JsonPrimitive(path))
}

internal fun buildFsRemoveParams(
    path: String,
    recursive: Boolean = true,
    force: Boolean = true,
): JsonObject = buildJsonObject {
    put("path", JsonPrimitive(path))
    put("recursive", JsonPrimitive(recursive))
    put("force", JsonPrimitive(force))
}

internal fun buildFsCopyParams(
    sourcePath: String,
    destinationPath: String,
    recursive: Boolean = false,
): JsonObject = buildJsonObject {
    put("sourcePath", JsonPrimitive(sourcePath))
    put("destinationPath", JsonPrimitive(destinationPath))
    put("recursive", JsonPrimitive(recursive))
}

internal fun buildFsWatchParams(watchId: String, path: String): JsonObject = buildJsonObject {
    put("watchId", JsonPrimitive(watchId))
    put("path", JsonPrimitive(path))
}

internal fun buildFsUnwatchParams(watchId: String): JsonObject = buildJsonObject {
    put("watchId", JsonPrimitive(watchId))
}

internal fun buildFuzzyFileSearchParams(
    query: String,
    roots: List<String>,
    cancellationToken: String? = null,
): JsonObject = buildJsonObject {
    put("query", JsonPrimitive(query))
    put("roots", buildJsonArray {
        roots.forEach { add(JsonPrimitive(it)) }
    })
    cancellationToken?.let { put("cancellationToken", JsonPrimitive(it)) }
}

internal fun buildFuzzyFileSearchSessionStartParams(
    sessionId: String,
    roots: List<String>,
): JsonObject = buildJsonObject {
    put("sessionId", JsonPrimitive(sessionId))
    put("roots", buildJsonArray {
        roots.forEach { add(JsonPrimitive(it)) }
    })
}

internal fun buildFuzzyFileSearchSessionUpdateParams(
    sessionId: String,
    query: String,
): JsonObject = buildJsonObject {
    put("sessionId", JsonPrimitive(sessionId))
    put("query", JsonPrimitive(query))
}

internal fun buildFuzzyFileSearchSessionStopParams(sessionId: String): JsonObject = buildJsonObject {
    put("sessionId", JsonPrimitive(sessionId))
}

internal fun buildMcpResourceReadParams(
    threadId: String,
    server: String,
    uri: String,
): JsonObject = buildJsonObject {
    put("threadId", JsonPrimitive(threadId))
    put("server", JsonPrimitive(server))
    put("uri", JsonPrimitive(uri))
}

internal fun buildThreadSetNameParams(
    threadId: String,
    name: String,
): JsonObject = buildJsonObject {
    put("threadId", JsonPrimitive(threadId))
    put("name", JsonPrimitive(name))
}

internal fun buildThreadMetadataUpdateParams(
    threadId: String,
    sha: String? = null,
    branch: String? = null,
    originUrl: String? = null,
): JsonObject = buildJsonObject {
    put("threadId", JsonPrimitive(threadId))
    put("gitInfo", buildJsonObject {
        sha?.let { put("sha", JsonPrimitive(it)) }
        branch?.let { put("branch", JsonPrimitive(it)) }
        originUrl?.let { put("originUrl", JsonPrimitive(it)) }
    })
}

internal fun buildThreadReadParams(
    threadId: String,
    includeTurns: Boolean = true,
): JsonObject = buildJsonObject {
    put("threadId", JsonPrimitive(threadId))
    put("includeTurns", JsonPrimitive(includeTurns))
}

internal fun buildThreadLoadedListParams(
    cursor: String? = null,
    limit: Int? = 100,
): JsonObject = buildJsonObject {
    put("cursor", cursor?.let(::JsonPrimitive) ?: JsonNull)
    limit?.let { put("limit", JsonPrimitive(it)) }
}

internal fun parseThreadLoadedListResponse(result: JsonObject): Pair<List<String>, String?> =
    result.array("data").orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull } to result.string("nextCursor")

internal fun buildThreadUnsubscribeParams(threadId: String): JsonObject = buildJsonObject {
    put("threadId", JsonPrimitive(threadId))
}

internal fun buildCommandExecParams(
    command: List<String>,
    cwd: String? = null,
    timeoutMs: Long? = 15_000L,
    sandboxDangerFullAccess: Boolean = false,
): JsonObject = buildJsonObject {
    put("command", buildJsonArray {
        command.forEach { add(JsonPrimitive(it)) }
    })
    timeoutMs?.let { put("timeoutMs", JsonPrimitive(it)) }
    cwd?.let { put("cwd", JsonPrimitive(it)) }
    if (sandboxDangerFullAccess) {
        put("sandboxPolicy", buildJsonObject {
            put("type", JsonPrimitive("dangerFullAccess"))
        })
    }
}

internal fun buildThreadShellCommandParams(
    threadId: String,
    command: String,
): JsonObject = buildJsonObject {
    put("threadId", JsonPrimitive(threadId))
    put("command", JsonPrimitive(command))
}

internal fun buildThreadBackgroundTerminalsCleanParams(threadId: String): JsonObject = buildJsonObject {
    put("threadId", JsonPrimitive(threadId))
}

internal fun parseCommandExecResponse(result: JsonObject): CommandExecWireResult =
    CommandExecWireResult(
        exitCode = result.int("exitCode") ?: -1,
        stdout = result.string("stdout").orEmpty(),
        stderr = result.string("stderr").orEmpty(),
    )

internal fun parseCommandExecOutputDelta(params: JsonObject): CommandExecOutputDeltaWire? {
    val processId = params.string("processId") ?: return null
    val stream = params.string("stream") ?: "stdout"
    val raw = params.string("deltaBase64").orEmpty()
    val text = decodeBase64Text(raw)
    val decodeError = if (text.startsWith("<invalid base64")) text else null
    return CommandExecOutputDeltaWire(
        processId = processId,
        stream = stream,
        text = text,
        capReached = params.bool("capReached") ?: false,
        decodeError = decodeError,
    )
}

internal fun parseMcpResourceReadResponse(result: JsonObject): List<McpResourceContentUiState> =
    result.array("contents").orEmpty().mapNotNull { element ->
        val content = element as? JsonObject ?: return@mapNotNull null
        val uri = content.string("uri") ?: return@mapNotNull null
        McpResourceContentUiState(
            uri = uri,
            mimeType = content.string("mimeType"),
            text = content.string("text"),
            blobBase64 = content.string("blob"),
        )
    }

internal data class FsReadFileContent(
    val text: String?,
    val disabledReason: String?,
)

private const val MaxInlineTextFileBytes = 512_000

internal fun parseFsReadFileResponse(result: JsonObject): FsReadFileContent {
    val data = Base64.getDecoder().decode(result.string("dataBase64").orEmpty())
    if (data.size > MaxInlineTextFileBytes) {
        return FsReadFileContent(
            text = null,
            disabledReason = "File is ${data.size} bytes; Android disables inline editing above $MaxInlineTextFileBytes bytes until fs/readFile supports paging.",
        )
    }
    if (data.any { it == 0.toByte() }) {
        return FsReadFileContent(
            text = null,
            disabledReason = "File looks binary; Android disables text editing for fs/readFile binary payloads.",
        )
    }
    return try {
        val decoder = Charsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
        FsReadFileContent(text = decoder.decode(ByteBuffer.wrap(data)).toString(), disabledReason = null)
    } catch (_: CharacterCodingException) {
        FsReadFileContent(
            text = null,
            disabledReason = "File is not valid UTF-8 text; Android disables inline editing for this fs/readFile payload.",
        )
    }
}

internal fun parseFsReadDirectoryResponse(
    parentPath: String,
    result: JsonObject,
): List<FileSystemEntryUiState> =
    result.array("entries").orEmpty().mapNotNull { element ->
        val entry = element as? JsonObject ?: return@mapNotNull null
        val name = entry.string("fileName") ?: return@mapNotNull null
        FileSystemEntryUiState(
            name = name,
            path = joinFsPath(parentPath, name),
            isDirectory = entry.bool("isDirectory") ?: false,
            isFile = entry.bool("isFile") ?: false,
        )
    }.sortedWith(compareByDescending<FileSystemEntryUiState> { it.isDirectory }.thenBy { it.name.lowercase() })

internal fun parseFsMetadataResponse(
    path: String,
    result: JsonObject,
): FileSystemMetadataUiState =
    FileSystemMetadataUiState(
        path = path,
        isDirectory = result.bool("isDirectory") ?: false,
        isFile = result.bool("isFile") ?: false,
        createdAtMs = result.long("createdAtMs") ?: 0L,
        modifiedAtMs = result.long("modifiedAtMs") ?: 0L,
    )

internal fun parseFsChangedPaths(params: JsonObject): Pair<String?, List<String>> =
    params.string("watchId") to params.array("changedPaths").orEmpty().mapNotNull { element ->
        (element as? JsonPrimitive)?.contentOrNull
    }

internal fun parseFuzzyFileSearchResponse(result: JsonObject): List<FuzzyFileSearchMatch> =
    parseFuzzyFileSearchMatches(result.array("files"))

internal data class FuzzyFileSearchSessionUpdateWire(
    val sessionId: String,
    val query: String,
    val files: List<FuzzyFileSearchMatch>,
)

internal fun parseFuzzyFileSearchSessionUpdated(params: JsonObject): FuzzyFileSearchSessionUpdateWire? {
    val sessionId = params.string("sessionId") ?: return null
    return FuzzyFileSearchSessionUpdateWire(
        sessionId = sessionId,
        query = params.string("query").orEmpty(),
        files = parseFuzzyFileSearchMatches(params.array("files")),
    )
}

internal fun parseFuzzyFileSearchSessionCompleted(params: JsonObject): String? =
    params.string("sessionId")

private fun parseFuzzyFileSearchMatches(files: JsonArray?): List<FuzzyFileSearchMatch> =
    files.orEmpty().mapNotNull { element ->
        val file = element as? JsonObject ?: return@mapNotNull null
        FuzzyFileSearchMatch(
            root = file.string("root") ?: return@mapNotNull null,
            path = file.string("path") ?: return@mapNotNull null,
            matchType = file.string("matchType") ?: "file",
            fileName = file.string("fileName") ?: file.string("path").orEmpty().substringAfterLast('/').substringAfterLast('\\'),
            score = file.int("score") ?: 0,
            indices = file.array("indices").orEmpty().mapNotNull { index ->
                (index as? JsonPrimitive)?.jsonPrimitive?.contentOrNull?.toIntOrNull()
            },
            disabledReason = fuzzyFileSearchDisabledReason(
                matchType = file.string("matchType") ?: "file",
                path = file.string("path").orEmpty(),
            ),
        )
    }.sortedWith(compareByDescending<FuzzyFileSearchMatch> { it.score }.thenBy { it.path.lowercase() })

private fun fuzzyFileSearchDisabledReason(matchType: String, path: String): String? {
    if (matchType.equals("directory", ignoreCase = true)) {
        return "Directories cannot be attached to turn/start; select a file."
    }
    val extension = path.substringAfterLast('.', missingDelimiterValue = "").lowercase()
    val binaryExtensions = setOf(
        "apk", "bin", "class", "dex", "dll", "dmg", "exe", "jar", "keystore", "lockb",
        "o", "pdf", "so", "wasm", "zip", "7z", "gz", "tar", "xz",
    )
    return if (extension in binaryExtensions) {
        "Binary or archive files are disabled for composer attachment; use the filesystem viewer instead."
    } else {
        null
    }
}

internal fun buildAppsListParams(
    threadId: String? = null,
    cursor: String? = null,
    limit: Int? = 100,
    forceRefetch: Boolean = false,
): JsonObject = buildJsonObject {
    put("cursor", cursor?.let(::JsonPrimitive) ?: JsonNull)
    limit?.let { put("limit", JsonPrimitive(it)) }
    put("threadId", threadId?.let(::JsonPrimitive) ?: JsonNull)
    if (forceRefetch) {
        put("forceRefetch", JsonPrimitive(true))
    }
}

internal fun parseAppsListResponse(result: JsonObject): Pair<List<AppUiEntry>, String?> =
    result.array("data").orEmpty().mapNotNull { element ->
        parseAppInfo(element as? JsonObject)
    } to result.string("nextCursor")

private fun parseAppInfo(app: JsonObject?): AppUiEntry? {
    app ?: return null
    val id = app.string("id") ?: return null
    val name = app.string("name") ?: id
    return AppUiEntry(
        id = id,
        name = name,
        description = app.string("description"),
        logoUrl = app.string("logoUrl") ?: app.string("logoUrlDark"),
        distributionChannel = app.string("distributionChannel"),
        installUrl = app.string("installUrl"),
        isAccessible = app.bool("isAccessible") ?: false,
        isEnabled = app.bool("isEnabled") ?: true,
        pluginDisplayNames = app.array("pluginDisplayNames").orEmpty().mapNotNull {
            (it as? JsonPrimitive)?.contentOrNull
        },
    )
}

internal fun decodeBase64Text(value: String): String =
    runCatching { Base64.getDecoder().decode(value).toString(Charsets.UTF_8) }
        .getOrElse { "<invalid base64 command/exec output>" }

private fun joinFsPath(parentPath: String, childName: String): String {
    if (parentPath.isBlank()) return childName
    if (parentPath.endsWith("/") || parentPath.endsWith("\\")) return parentPath + childName
    val separator = if ("\\" in parentPath && "/" !in parentPath) "\\" else "/"
    return parentPath + separator + childName
}

private fun JsonObject.mcpSchemaOptions(): List<UserInputOption> {
    val enumOptions = (array("enum")).orEmpty().mapNotNull { primitiveOption(it) }
    if (enumOptions.isNotEmpty()) return enumOptions

    val unionOptions = (array("oneOf") ?: array("anyOf")).orEmpty().mapNotNull { schemaOption(it) }
    if (unionOptions.isNotEmpty()) return unionOptions

    val itemSchema = obj("items")
    val itemEnumOptions = (itemSchema?.array("enum")).orEmpty().mapNotNull { primitiveOption(it) }
    if (itemEnumOptions.isNotEmpty()) return itemEnumOptions

    val itemUnionOptions = (itemSchema?.array("anyOf") ?: itemSchema?.array("oneOf")).orEmpty().mapNotNull { schemaOption(it) }
    if (itemUnionOptions.isNotEmpty()) return itemUnionOptions

    return if (string("type") == "boolean") {
        listOf(
            UserInputOption(label = "true", value = "true"),
            UserInputOption(label = "false", value = "false"),
        )
    } else {
        emptyList()
    }
}

private fun JsonObject.mcpDefaultValues(): List<String> {
    val default = this["default"] ?: return emptyList()
    return when (default) {
        is JsonArray -> default.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
        is JsonPrimitive -> listOfNotNull(default.contentOrNull)
        else -> emptyList()
    }
}

private fun JsonObject.mcpValidationHints(required: Boolean): List<String> = buildList {
    if (required) add("Required")
    string("format")?.let { format -> add("Format: $format") }
    int("minLength")?.let { add("Min length: $it") }
    int("maxLength")?.let { add("Max length: $it") }
    int("minItems")?.let { add("Min selections: $it") }
    int("maxItems")?.let { add("Max selections: $it") }
    numberContent("minimum")?.let { add("Minimum: $it") }
    numberContent("maximum")?.let { add("Maximum: $it") }
}

private fun JsonObject.numberContent(key: String): String? =
    this[key]?.jsonPrimitive?.contentOrNull

private fun primitiveOption(element: JsonElement): UserInputOption? {
    val value = (element as? JsonPrimitive)?.contentOrNull ?: return null
    return UserInputOption(label = value, value = value)
}

private fun schemaOption(element: JsonElement): UserInputOption? {
    val obj = element as? JsonObject ?: return primitiveOption(element)
    val value = obj["const"]?.jsonPrimitive?.contentOrNull
        ?: obj.array("enum")?.firstOrNull()?.jsonPrimitive?.contentOrNull
        ?: return null
    return UserInputOption(
        label = obj.string("title") ?: value,
        value = value,
        description = obj.string("description"),
    )
}

private fun userInputAnswerToJson(values: List<String>): JsonElement {
    val filtered = values.filter { it.isNotBlank() }
    return when (filtered.size) {
        0 -> JsonPrimitive("")
        1 -> JsonPrimitive(filtered.single())
        else -> buildJsonArray {
            filtered.forEach { add(JsonPrimitive(it)) }
        }
    }
}
