package com.openai.codex.androidtablet.ui

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.AccessTime
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Archive
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.BrowseGallery
import androidx.compose.material.icons.outlined.Cable
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.ColorLens
import androidx.compose.material.icons.outlined.Computer
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Security
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material.icons.outlined.Storage
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector

enum class CodexIconName {
    Account,
    Add,
    Archive,
    Attach,
    Automation,
    Browser,
    Cable,
    ChevronDown,
    Code,
    Computer,
    Edit,
    ExternalLink,
    Folder,
    Help,
    Layers,
    Link,
    Logout,
    Mic,
    MoreHorizontal,
    Palette,
    Pin,
    Play,
    Refresh,
    Security,
    Send,
    Settings,
    SidebarCollapse,
    SidebarExpand,
    Stop,
    Storage,
    Warning,
}

fun codexIconVector(name: CodexIconName): ImageVector = when (name) {
    CodexIconName.Account -> Icons.Outlined.AccountCircle
    CodexIconName.Add -> Icons.Outlined.Add
    CodexIconName.Archive -> Icons.Outlined.Archive
    CodexIconName.Attach -> Icons.Outlined.AttachFile
    CodexIconName.Automation -> Icons.Outlined.AccessTime
    CodexIconName.Browser -> Icons.Outlined.BrowseGallery
    CodexIconName.Cable -> Icons.Outlined.Cable
    CodexIconName.ChevronDown -> Icons.Outlined.KeyboardArrowDown
    CodexIconName.Code -> Icons.Outlined.Code
    CodexIconName.Computer -> Icons.Outlined.Computer
    CodexIconName.Edit -> Icons.Outlined.Edit
    CodexIconName.ExternalLink -> Icons.AutoMirrored.Outlined.OpenInNew
    CodexIconName.Folder -> Icons.Outlined.Folder
    CodexIconName.Help -> Icons.AutoMirrored.Outlined.HelpOutline
    CodexIconName.Layers -> Icons.Outlined.Layers
    CodexIconName.Link -> Icons.Outlined.Link
    CodexIconName.Logout -> Icons.AutoMirrored.Outlined.Logout
    CodexIconName.Mic -> Icons.Outlined.Mic
    CodexIconName.MoreHorizontal -> Icons.Outlined.MoreHoriz
    CodexIconName.Palette -> Icons.Outlined.ColorLens
    CodexIconName.Pin -> Icons.Outlined.PushPin
    CodexIconName.Play -> Icons.Outlined.PlayArrow
    CodexIconName.Refresh -> Icons.Outlined.Refresh
    CodexIconName.Security -> Icons.Outlined.Security
    CodexIconName.Send -> Icons.AutoMirrored.Outlined.Send
    CodexIconName.Settings -> Icons.Outlined.Settings
    CodexIconName.SidebarCollapse -> Icons.AutoMirrored.Outlined.KeyboardArrowLeft
    CodexIconName.SidebarExpand -> Icons.AutoMirrored.Outlined.KeyboardArrowRight
    CodexIconName.Stop -> Icons.Outlined.Stop
    CodexIconName.Storage -> Icons.Outlined.Storage
    CodexIconName.Warning -> Icons.Outlined.WarningAmber
}

@Composable
fun CodexIcon(
    name: CodexIconName,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    tint: Color = Color.Unspecified,
) {
    Icon(
        imageVector = codexIconVector(name),
        contentDescription = contentDescription,
        modifier = modifier,
        tint = tint,
    )
}
