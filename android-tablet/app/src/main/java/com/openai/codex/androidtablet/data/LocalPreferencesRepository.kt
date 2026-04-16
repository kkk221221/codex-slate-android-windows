package com.openai.codex.androidtablet.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.openai.codex.androidtablet.appearance.AppearanceSettings
import com.openai.codex.androidtablet.appearance.DEFAULT_ENDPOINT_URL
import com.openai.codex.androidtablet.appearance.createDefaultAppearanceSettings
import com.openai.codex.androidtablet.model.RuntimeTopology
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "codex_tablet_preferences")

data class PreferencesSnapshot(
    val endpointUrl: String = DEFAULT_ENDPOINT_URL,
    val appearanceSettings: AppearanceSettings = createDefaultAppearanceSettings(),
    val selectedWorkspaceId: String? = null,
    val runtimeTopology: RuntimeTopology = RuntimeTopology.LinuxUserspace,
    val localRuntimeConfigSummary: String? = null,
    val localRuntimeLastHealth: String? = null,
)

interface PreferencesDataSource {
    val snapshots: Flow<PreferencesSnapshot>

    suspend fun saveEndpoint(url: String)

    suspend fun saveAppearance(settings: AppearanceSettings)

    suspend fun saveSelectedWorkspace(workspaceId: String?)

    suspend fun saveRuntimeTopology(topology: RuntimeTopology)

    suspend fun saveLocalRuntimeConfigSummary(summary: String?)

    suspend fun saveLocalRuntimeLastHealth(health: String?)
}

class LocalPreferencesRepository(
    private val context: Context,
) : PreferencesDataSource {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    private val endpointKey = stringPreferencesKey("endpoint_url")
    private val appearanceKey = stringPreferencesKey("appearance_settings")
    private val selectedWorkspaceKey = stringPreferencesKey("selected_workspace_id")
    private val runtimeTopologyKey = stringPreferencesKey("runtime_topology")
    private val localRuntimeConfigSummaryKey = stringPreferencesKey("local_runtime_config_summary")
    private val localRuntimeLastHealthKey = stringPreferencesKey("local_runtime_last_health")

    override val snapshots: Flow<PreferencesSnapshot> = context.dataStore.data.map { preferences ->
        PreferencesSnapshot(
            endpointUrl = preferences[endpointKey] ?: DEFAULT_ENDPOINT_URL,
            appearanceSettings = preferences[appearanceKey]?.let {
                runCatching { json.decodeFromString<AppearanceSettings>(it) }.getOrNull()
            } ?: createDefaultAppearanceSettings(),
            selectedWorkspaceId = preferences[selectedWorkspaceKey],
            runtimeTopology = preferences[runtimeTopologyKey]?.let {
                runCatching { RuntimeTopology.valueOf(it) }.getOrNull()
            } ?: RuntimeTopology.LinuxUserspace,
            localRuntimeConfigSummary = preferences[localRuntimeConfigSummaryKey],
            localRuntimeLastHealth = preferences[localRuntimeLastHealthKey],
        )
    }

    override suspend fun saveEndpoint(url: String) {
        context.dataStore.edit { prefs ->
            prefs[endpointKey] = url
        }
    }

    override suspend fun saveAppearance(settings: AppearanceSettings) {
        context.dataStore.edit { prefs ->
            prefs[appearanceKey] = json.encodeToString(AppearanceSettings.serializer(), settings)
        }
    }

    override suspend fun saveSelectedWorkspace(workspaceId: String?) {
        context.dataStore.edit { prefs ->
            if (workspaceId == null) {
                prefs.remove(selectedWorkspaceKey)
            } else {
                prefs[selectedWorkspaceKey] = workspaceId
            }
        }
    }

    override suspend fun saveRuntimeTopology(topology: RuntimeTopology) {
        context.dataStore.edit { prefs ->
            prefs[runtimeTopologyKey] = topology.name
        }
    }

    override suspend fun saveLocalRuntimeConfigSummary(summary: String?) {
        context.dataStore.edit { prefs ->
            if (summary == null) {
                prefs.remove(localRuntimeConfigSummaryKey)
            } else {
                prefs[localRuntimeConfigSummaryKey] = summary
            }
        }
    }

    override suspend fun saveLocalRuntimeLastHealth(health: String?) {
        context.dataStore.edit { prefs ->
            if (health == null) {
                prefs.remove(localRuntimeLastHealthKey)
            } else {
                prefs[localRuntimeLastHealthKey] = health
            }
        }
    }
}
