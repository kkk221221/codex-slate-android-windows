package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.UserInputPrompt
import com.openai.codex.androidtablet.model.UserInputPromptKind
import com.openai.codex.androidtablet.model.ComposerInputItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

class CoreProtocolMappersTest {
    @Test
    fun parseMcpElicitationPrompt_preservesOneOfConstValuesBehindLabels() {
        val prompt = parseMcpElicitationPrompt(
            requestId = "req-1",
            params = buildJsonObject {
                put("serverName", "browser")
                put("mode", "form")
                put("threadId", "thr-1")
                put("turnId", "turn-1")
                put("message", "Choose how browser control should proceed.")
                put("requestedSchema", buildJsonObject {
                    put("required", buildJsonArray { add(JsonPrimitive("mode")) })
                    put("properties", buildJsonObject {
                        put("mode", buildJsonObject {
                            put("type", "string")
                            put("title", "Control mode")
                            put("oneOf", buildJsonArray {
                                add(buildJsonObject {
                                    put("title", "Assistant control")
                                    put("const", "assistant")
                                })
                                add(buildJsonObject {
                                    put("title", "User control")
                                    put("const", "user")
                                })
                            })
                        })
                        put("secret", buildJsonObject {
                            put("type", "string")
                            put("title", "Token")
                            put("format", "password")
                            put("minLength", 8)
                        })
                        put("targets", buildJsonObject {
                            put("type", "array")
                            put("title", "Targets")
                            put("minItems", 1)
                            put("maxItems", 2)
                            put("default", buildJsonArray { add(JsonPrimitive("transcript")) })
                            put("items", buildJsonObject {
                                put("enum", buildJsonArray {
                                    add(JsonPrimitive("transcript"))
                                    add(JsonPrimitive("git"))
                                })
                            })
                        })
                        put("callback", buildJsonObject {
                            put("type", "string")
                            put("title", "Callback URL")
                            put("format", "uri")
                            put("default", "https://example.test/callback")
                        })
                    })
                })
            },
        )

        requireNotNull(prompt)
        assertEquals(UserInputPromptKind.McpElicitationForm, prompt.kind)
        assertEquals("MCP elicitation: browser", prompt.title)
        assertEquals("thr-1", prompt.threadId)
        assertEquals("turn-1", prompt.turnId)
        val modeQuestion = prompt.questions.single { it.id == "mode" }
        assertFalse(modeQuestion.isOther)
        assertTrue(modeQuestion.required)
        assertTrue(modeQuestion.validationHints.contains("Required"))
        assertEquals("Assistant control", modeQuestion.options[0].label)
        assertEquals("assistant", modeQuestion.options[0].value)
        assertEquals("User control", modeQuestion.options[1].label)
        assertEquals("user", modeQuestion.options[1].value)
        val secretQuestion = prompt.questions.single { it.id == "secret" }
        assertTrue(secretQuestion.isSecret)
        assertTrue(secretQuestion.isOther)
        assertTrue(secretQuestion.validationHints.contains("Format: password"))
        assertTrue(secretQuestion.validationHints.contains("Min length: 8"))
        val targetsQuestion = prompt.questions.single { it.id == "targets" }
        assertTrue(targetsQuestion.allowsMultiple)
        assertEquals(listOf("transcript"), targetsQuestion.defaultValues)
        assertEquals(1, targetsQuestion.minValues)
        assertEquals(2, targetsQuestion.maxValues)
        assertTrue(targetsQuestion.validationHints.contains("Min selections: 1"))
        assertTrue(targetsQuestion.validationHints.contains("Max selections: 2"))
        assertEquals("transcript", targetsQuestion.options[0].value)
        assertEquals("git", targetsQuestion.options[1].value)
        val callbackQuestion = prompt.questions.single { it.id == "callback" }
        assertEquals(listOf("https://example.test/callback"), callbackQuestion.defaultValues)
        assertEquals("uri", callbackQuestion.format)
        assertTrue(callbackQuestion.validationHints.contains("Format: uri"))
    }

    @Test
    fun buildUserInputResponsePayload_preservesMcpFormAnswerValues() {
        val prompt = UserInputPrompt(
            requestId = "req-1",
            kind = UserInputPromptKind.McpElicitationForm,
            questions = emptyList(),
        )

        val response = buildUserInputResponsePayload(
            prompt = prompt,
            answers = mapOf("mode" to listOf("assistant"), "paths" to listOf("a.txt", "b.txt")),
        )

        assertEquals("accept", response["action"]?.jsonPrimitive?.content)
        assertEquals(JsonNull, response["_meta"])
        val content = response["content"]!!.jsonObject
        assertEquals("assistant", content["mode"]?.jsonPrimitive?.content)
        assertEquals(listOf("a.txt", "b.txt"), content["paths"]!!.jsonArray.map { it.jsonPrimitive.content })
    }

    @Test
    fun buildUserInputResponsePayload_mapsMcpUrlChoiceToAcceptOrCancel() {
        val prompt = UserInputPrompt(
            requestId = "req-1",
            kind = UserInputPromptKind.McpElicitationUrl,
            questions = emptyList(),
        )

        val accept = buildUserInputResponsePayload(prompt, mapOf("url" to listOf("open")))
        val cancel = buildUserInputResponsePayload(prompt, mapOf("url" to listOf("cancel")))

        assertEquals("accept", accept["action"]?.jsonPrimitive?.content)
        assertEquals("cancel", cancel["action"]?.jsonPrimitive?.content)
        assertEquals(JsonNull, accept["content"])
    }

    @Test
    fun buildUnsupportedDynamicToolCallResult_returnsProtocolErrorContentItem() {
        val response = buildUnsupportedDynamicToolCallResult(
            requestId = "req-tool",
            params = buildJsonObject {
                put("tool", "browser.click")
                put("callId", "call-7")
            },
        )

        assertEquals(false, response["success"]?.jsonPrimitive?.content?.toBoolean())
        val item = response["contentItems"]!!.jsonArray.single().jsonObject
        assertEquals("inputText", item["type"]?.jsonPrimitive?.content)
        assertTrue(item["text"]!!.jsonPrimitive.content.contains("browser.click"))
        assertTrue(item["text"]!!.jsonPrimitive.content.contains("call-7"))
    }

    @Test
    fun androidDynamicToolSpecAndResponse_matchAppServerShape() {
        val specs = buildAndroidDynamicToolSpecs()
        val spec = specs.first { it.jsonObject["name"]?.jsonPrimitive?.content == "embedded_browser" }.jsonObject
        val toolNames = specs.map { it.jsonObject["name"]?.jsonPrimitive?.content }
        val schema = spec["inputSchema"]!!.jsonObject
        val actionEnum = schema["properties"]!!
            .jsonObject["action"]!!
            .jsonObject["enum"]!!
            .jsonArray
            .map { it.jsonPrimitive.content }
        val call = parseDynamicToolCallParams(buildJsonObject {
            put("threadId", "thread-1")
            put("turnId", "turn-1")
            put("callId", "call-1")
            put("tool", "embedded_browser")
            put("arguments", buildJsonObject {
                put("action", "navigate")
                put("url", "https://example.com")
            })
        })
        val response = buildDynamicToolTextResult("dynamic-ok", success = true)

        assertTrue(toolNames.contains("android.fs.readFile"))
        assertTrue(toolNames.contains("android.fs.readDirectory"))
        assertEquals("embedded_browser", spec["name"]?.jsonPrimitive?.content)
        assertTrue(actionEnum.contains("get_state"))
        assertTrue(actionEnum.contains("navigate"))
        assertTrue(actionEnum.contains("open_external"))
        assertTrue(actionEnum.contains("set_control_mode"))
        requireNotNull(call)
        assertEquals("thread-1", call.threadId)
        assertEquals("turn-1", call.turnId)
        assertEquals("call-1", call.callId)
        assertEquals("embedded_browser", call.tool)
        assertEquals("navigate", dynamicToolArgumentsObject(call.arguments)["action"]?.jsonPrimitive?.content)
        assertTrue(response["success"]!!.jsonPrimitive.boolean)
        assertEquals("inputText", response["contentItems"]!!.jsonArray.single().jsonObject["type"]?.jsonPrimitive?.content)
        assertEquals("dynamic-ok", response["contentItems"]!!.jsonArray.single().jsonObject["text"]?.jsonPrimitive?.content)
    }

    @Test
    fun turnInputPayload_serializesStructuredComposerItems() {
        val payload = buildTurnInputPayload(
            text = "  inspect this  ",
            attachments = listOf(
                ComposerInputItem.Image(
                    id = "image-1",
                    url = "https://example.com/diagram.png",
                ),
                ComposerInputItem.LocalImage(
                    id = "local-image-1",
                    path = "/workspace/screenshot.png",
                ),
                ComposerInputItem.Skill(
                    id = "skill-1",
                    name = "skill-creator",
                    path = "/repo/.codex/skills/skill-creator/SKILL.md",
                ),
                ComposerInputItem.Mention(
                    id = "mention-1",
                    name = "Demo App",
                    path = "app://demo-app",
                ),
            ),
        )

        assertEquals("text", payload[0].jsonObject["type"]?.jsonPrimitive?.content)
        assertEquals("inspect this", payload[0].jsonObject["text"]?.jsonPrimitive?.content)
        assertEquals("image", payload[1].jsonObject["type"]?.jsonPrimitive?.content)
        assertEquals("https://example.com/diagram.png", payload[1].jsonObject["url"]?.jsonPrimitive?.content)
        assertEquals("localImage", payload[2].jsonObject["type"]?.jsonPrimitive?.content)
        assertEquals("/workspace/screenshot.png", payload[2].jsonObject["path"]?.jsonPrimitive?.content)
        assertEquals("skill", payload[3].jsonObject["type"]?.jsonPrimitive?.content)
        assertEquals("skill-creator", payload[3].jsonObject["name"]?.jsonPrimitive?.content)
        assertEquals("/repo/.codex/skills/skill-creator/SKILL.md", payload[3].jsonObject["path"]?.jsonPrimitive?.content)
        assertEquals("mention", payload[4].jsonObject["type"]?.jsonPrimitive?.content)
        assertEquals("Demo App", payload[4].jsonObject["name"]?.jsonPrimitive?.content)
        assertEquals("app://demo-app", payload[4].jsonObject["path"]?.jsonPrimitive?.content)
    }

    @Test
    fun decodeBase64Text_decodesOutputDeltaAndSurfacesInvalidData() {
        assertEquals("hello\n", decodeBase64Text("aGVsbG8K"))
        assertEquals("<invalid base64 command/exec output>", decodeBase64Text("***"))
    }

    @Test
    fun fsPayloadBuilders_matchAppServerCamelCaseFields() {
        val write = buildFsWriteFileParams("/tmp/a.txt", "hello")
        val copy = buildFsCopyParams("/tmp/a.txt", "/tmp/b.txt", recursive = true)
        val remove = buildFsRemoveParams("/tmp/b.txt", recursive = false, force = false)
        val watch = buildFsWatchParams("watch-1", "/tmp")

        assertEquals("/tmp/a.txt", write["path"]?.jsonPrimitive?.content)
        assertEquals("aGVsbG8=", write["dataBase64"]?.jsonPrimitive?.content)
        assertEquals("/tmp/a.txt", copy["sourcePath"]?.jsonPrimitive?.content)
        assertEquals("/tmp/b.txt", copy["destinationPath"]?.jsonPrimitive?.content)
        assertTrue(copy["recursive"]!!.jsonPrimitive.boolean)
        assertEquals("/tmp/b.txt", remove["path"]?.jsonPrimitive?.content)
        assertFalse(remove["recursive"]!!.jsonPrimitive.boolean)
        assertFalse(remove["force"]!!.jsonPrimitive.boolean)
        assertEquals("watch-1", watch["watchId"]?.jsonPrimitive?.content)
    }

    @Test
    fun fsResponseParsers_decodeFileDirectoryMetadataAndChangedNotification() {
        val text = parseFsReadFileResponse(buildJsonObject {
            put("dataBase64", "aGVsbG8K")
        })
        val entries = parseFsReadDirectoryResponse(
            parentPath = "C:\\workspace",
            result = buildJsonObject {
                put("entries", buildJsonArray {
                    add(buildJsonObject {
                        put("fileName", "file.txt")
                        put("isDirectory", false)
                        put("isFile", true)
                    })
                    add(buildJsonObject {
                        put("fileName", "src")
                        put("isDirectory", true)
                        put("isFile", false)
                    })
                })
            },
        )
        val metadata = parseFsMetadataResponse(
            path = "C:\\workspace\\file.txt",
            result = buildJsonObject {
                put("isDirectory", false)
                put("isFile", true)
                put("createdAtMs", 10L)
                put("modifiedAtMs", 20L)
            },
        )
        val changed = parseFsChangedPaths(buildJsonObject {
            put("watchId", "watch-1")
            put("changedPaths", buildJsonArray {
                add(JsonPrimitive("C:\\workspace\\file.txt"))
            })
        })

        assertEquals("hello\n", text.text)
        assertEquals(null, text.disabledReason)
        assertEquals("src", entries[0].name)
        assertEquals("C:\\workspace\\src", entries[0].path)
        assertTrue(entries[0].isDirectory)
        assertEquals("file.txt", entries[1].name)
        assertEquals("C:\\workspace\\file.txt", entries[1].path)
        assertEquals("C:\\workspace\\file.txt", metadata.path)
        assertTrue(metadata.isFile)
        assertEquals(20L, metadata.modifiedAtMs)
        assertEquals("watch-1", changed.first)
        assertEquals(listOf("C:\\workspace\\file.txt"), changed.second)
    }

    @Test
    fun fuzzyFileSearchPayloadsAndParsers_matchAppServerShapes() {
        val searchParams = buildFuzzyFileSearchParams(
            query = "main",
            roots = listOf("/workspace"),
            cancellationToken = "token-1",
        )
        val sessionStart = buildFuzzyFileSearchSessionStartParams("session-1", listOf("/workspace"))
        val sessionUpdate = buildFuzzyFileSearchSessionUpdateParams("session-1", "Main")
        val sessionStop = buildFuzzyFileSearchSessionStopParams("session-1")
        val filesPayload = buildJsonArray {
            add(buildJsonObject {
                put("root", "/workspace")
                put("path", "app/src/main.kt")
                put("matchType", "file")
                put("fileName", "main.kt")
                put("score", 97)
                put("indices", buildJsonArray {
                    add(JsonPrimitive(0))
                    add(JsonPrimitive(4))
                })
            })
            add(buildJsonObject {
                put("root", "/workspace")
                put("path", "app")
                put("matchType", "directory")
                put("fileName", "app")
                put("score", 40)
            })
        }
        val response = parseFuzzyFileSearchResponse(buildJsonObject {
            put("files", filesPayload)
        })
        val updated = parseFuzzyFileSearchSessionUpdated(buildJsonObject {
            put("sessionId", "session-1")
            put("query", "Main")
            put("files", filesPayload)
        })
        val completed = parseFuzzyFileSearchSessionCompleted(buildJsonObject {
            put("sessionId", "session-1")
        })

        assertEquals("main", searchParams["query"]?.jsonPrimitive?.content)
        assertEquals("/workspace", searchParams["roots"]!!.jsonArray.single().jsonPrimitive.content)
        assertEquals("token-1", searchParams["cancellationToken"]?.jsonPrimitive?.content)
        assertEquals("session-1", sessionStart["sessionId"]?.jsonPrimitive?.content)
        assertEquals("/workspace", sessionStart["roots"]!!.jsonArray.single().jsonPrimitive.content)
        assertEquals("Main", sessionUpdate["query"]?.jsonPrimitive?.content)
        assertEquals("session-1", sessionStop["sessionId"]?.jsonPrimitive?.content)
        assertEquals("app/src/main.kt", response.first().path)
        assertEquals("file", response.first().matchType)
        assertEquals(listOf(0, 4), response.first().indices)
        requireNotNull(updated)
        assertEquals("session-1", updated.sessionId)
        assertEquals("Main", updated.query)
        assertEquals("directory", updated.files.last().matchType)
        assertEquals("session-1", completed)
    }

    @Test
    fun mcpResourceReadPayloadAndParser_matchAppServerShape() {
        val params = buildMcpResourceReadParams(
            threadId = "thread-1",
            server = "browser-tools",
            uri = "browser://tabs/active",
        )
        val contents = parseMcpResourceReadResponse(buildJsonObject {
            put("contents", buildJsonArray {
                add(buildJsonObject {
                    put("uri", "browser://tabs/active")
                    put("mimeType", "text/markdown")
                    put("text", "# Active tab")
                })
                add(buildJsonObject {
                    put("uri", "browser://screenshot")
                    put("mimeType", "image/png")
                    put("blob", "iVBORw0KGgo=")
                })
            })
        })

        assertEquals("thread-1", params["threadId"]?.jsonPrimitive?.content)
        assertEquals("browser-tools", params["server"]?.jsonPrimitive?.content)
        assertEquals("browser://tabs/active", params["uri"]?.jsonPrimitive?.content)
        assertEquals(2, contents.size)
        assertEquals("text/markdown", contents[0].mimeType)
        assertEquals("# Active tab", contents[0].text)
        assertEquals("image/png", contents[1].mimeType)
        assertEquals("iVBORw0KGgo=", contents[1].blobBase64)
    }

    @Test
    fun threadSetNamePayload_matchesAppServerShape() {
        val params = buildThreadSetNameParams(
            threadId = "thread-1",
            name = "Android runtime audit",
        )

        assertEquals("thread-1", params["threadId"]?.jsonPrimitive?.content)
        assertEquals("Android runtime audit", params["name"]?.jsonPrimitive?.content)
    }

    @Test
    fun threadMetadataUpdatePayload_matchesAppServerShape() {
        val params = buildThreadMetadataUpdateParams(
            threadId = "thread-1",
            sha = "abc123",
            branch = "main",
            originUrl = "https://github.com/openai/codex.git",
        )
        val gitInfo = params["gitInfo"]!!.jsonObject

        assertEquals("thread-1", params["threadId"]?.jsonPrimitive?.content)
        assertEquals("abc123", gitInfo["sha"]?.jsonPrimitive?.content)
        assertEquals("main", gitInfo["branch"]?.jsonPrimitive?.content)
        assertEquals("https://github.com/openai/codex.git", gitInfo["originUrl"]?.jsonPrimitive?.content)
    }

    @Test
    fun threadLifecyclePayloadBuilders_matchAppServerShapes() {
        val read = buildThreadReadParams("thread-1", includeTurns = true)
        val loaded = buildThreadLoadedListParams(cursor = "cursor-1", limit = 20)
        val unsubscribe = buildThreadUnsubscribeParams("thread-1")
        val (loadedIds, nextCursor) = parseThreadLoadedListResponse(buildJsonObject {
            put("data", buildJsonArray {
                add(JsonPrimitive("thread-1"))
                add(JsonPrimitive("thread-2"))
            })
            put("nextCursor", "cursor-2")
        })

        assertEquals("thread-1", read["threadId"]?.jsonPrimitive?.content)
        assertTrue(read["includeTurns"]!!.jsonPrimitive.boolean)
        assertEquals("cursor-1", loaded["cursor"]?.jsonPrimitive?.content)
        assertEquals(20, loaded["limit"]?.jsonPrimitive?.content?.toInt())
        assertEquals("thread-1", unsubscribe["threadId"]?.jsonPrimitive?.content)
        assertEquals(listOf("thread-1", "thread-2"), loadedIds)
        assertEquals("cursor-2", nextCursor)
    }

    @Test
    fun commandExecPayloadBuilders_matchAppServerV2Shape() {
        val exec = buildCommandExecParams(
            command = listOf("sh", "-lc", "printf ready"),
            cwd = "/workspace",
            timeoutMs = null,
            sandboxDangerFullAccess = true,
        )
        val shell = buildThreadShellCommandParams("thread-1", "git status")
        val clean = buildThreadBackgroundTerminalsCleanParams("thread-1")

        assertEquals(listOf("sh", "-lc", "printf ready"), exec["command"]!!.jsonArray.map { it.jsonPrimitive.content })
        assertEquals("/workspace", exec["cwd"]?.jsonPrimitive?.content)
        assertEquals("dangerFullAccess", exec["sandboxPolicy"]!!.jsonObject["type"]?.jsonPrimitive?.content)
        assertEquals(null, exec["timeoutMs"])
        assertEquals(null, exec["tty"])
        assertEquals(null, exec["streamStdin"])
        assertEquals(null, exec["streamStdoutStderr"])
        assertEquals(null, exec["size"])
        assertEquals(null, exec["env"])
        assertEquals("thread-1", shell["threadId"]?.jsonPrimitive?.content)
        assertEquals("git status", shell["command"]?.jsonPrimitive?.content)
        assertEquals("thread-1", clean["threadId"]?.jsonPrimitive?.content)
    }

    @Test
    fun commandExecResponseAndOutputDeltaParsers_decodeTerminalWireData() {
        val response = parseCommandExecResponse(buildJsonObject {
            put("exitCode", 7)
            put("stdout", "out")
            put("stderr", "err")
        })
        val delta = parseCommandExecOutputDelta(buildJsonObject {
            put("processId", "proc-1")
            put("stream", "stderr")
            put("deltaBase64", "ZmFpbGVkCg==")
            put("capReached", true)
        })
        val invalid = parseCommandExecOutputDelta(buildJsonObject {
            put("processId", "proc-2")
            put("stream", "stdout")
            put("deltaBase64", "***")
        })

        assertEquals(7, response.exitCode)
        assertEquals("out", response.stdout)
        assertEquals("err", response.stderr)
        requireNotNull(delta)
        assertEquals("proc-1", delta.processId)
        assertEquals("stderr", delta.stream)
        assertEquals("failed\n", delta.text)
        assertTrue(delta.capReached)
        requireNotNull(invalid)
        assertTrue(invalid.decodeError!!.contains("invalid base64"))
    }

    @Test
    fun appsListPayloadAndParser_matchAppServerShapes() {
        val params = buildAppsListParams(
            threadId = "thread-1",
            cursor = "cursor-1",
            limit = 25,
            forceRefetch = true,
        )
        val (apps, nextCursor) = parseAppsListResponse(buildJsonObject {
            put("nextCursor", "cursor-2")
            put("data", buildJsonArray {
                add(buildJsonObject {
                    put("id", "demo-app")
                    put("name", "Demo App")
                    put("description", "Native Android host boundary.")
                    put("logoUrl", "https://example.com/logo.png")
                    put("distributionChannel", "marketplace")
                    put("installUrl", "https://example.com/install")
                    put("isAccessible", true)
                    put("isEnabled", false)
                    put("pluginDisplayNames", buildJsonArray {
                        add(JsonPrimitive("Demo Plugin"))
                    })
                })
            })
        })

        assertEquals("thread-1", params["threadId"]?.jsonPrimitive?.content)
        assertEquals("cursor-1", params["cursor"]?.jsonPrimitive?.content)
        assertEquals(25, params["limit"]?.jsonPrimitive?.content?.toInt())
        assertTrue(params["forceRefetch"]!!.jsonPrimitive.boolean)
        assertEquals("cursor-2", nextCursor)
        assertEquals("demo-app", apps.single().id)
        assertEquals("Demo App", apps.single().name)
        assertEquals("https://example.com/logo.png", apps.single().logoUrl)
        assertEquals("marketplace", apps.single().distributionChannel)
        assertEquals("https://example.com/install", apps.single().installUrl)
        assertTrue(apps.single().isAccessible)
        assertFalse(apps.single().isEnabled)
        assertEquals(listOf("Demo Plugin"), apps.single().pluginDisplayNames)
    }
}
