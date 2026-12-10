package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val FrostyColorScheme = darkColorScheme(
  primary = FrostCyan,
  secondary = WarmGold,
  tertiary = CranberryRed,
  background = FrostNight,
  surface = FrostDeep,
  onPrimary = FrostNight,
  onSecondary = FrostNight,
  onTertiary = SnowWhite,
  onBackground = SnowWhite,
  onSurface = SnowWhite,
)

@Composable
fun MyApplicationTheme(
  content: @Composable () -> Unit,
) {
  MaterialTheme(
    colorScheme = FrostyColorScheme,
    typography = Typography,
    content = content,
  )
}
