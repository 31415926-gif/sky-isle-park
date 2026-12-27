# [已废弃 2026-12-20] 本脚本不内联 assets.js/addons，产出残缺交付物且写同名文件。
# 请改用 build.ps1。守卫直接退出，防止误跑覆盖交付物。
Write-Error 'build-offline.ps1 已废弃：请运行 build.ps1（本脚本会产出缺资产的残缺交付物）' -ErrorAction Stop
exit 1
# ---- 以下为废弃代码，不再执行 ----
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$three = [System.IO.File]::ReadAllText((Join-Path $dir 'three.module.js'))
# export 列表 → const THREE 对象（整行替换，源码其余部分原样保留）
$three = [regex]::Replace($three, '(?m)^export \{(.*)\};$', 'const THREE = {$1};')
if ($three -notmatch 'const THREE = \{') { throw 'three.module.js: export block not found' }
if ($three -match '(?m)^export ') { throw 'three.module.js: leftover export statement' }

$html = [System.IO.File]::ReadAllText((Join-Path $dir 'index.html'))
# 去 importmap 块
$html = [regex]::Replace($html, '(?s)\s*<script type="importmap">.*?</script>', '')
# 去 import 行
$html = [regex]::Replace($html, "(?m)^\s*import \* as THREE from 'three';\r?\n", '')
# 在 module script 起始后注入 three.js 源码
$marker = '<script type="module">'
$idx = $html.IndexOf($marker)
if ($idx -lt 0) { throw 'module script marker not found' }
$html = $html.Insert($idx + $marker.Length, "`n" + $three)

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $dir 'sky-isle-park-offline.html'), $html, $utf8NoBom)
$len = (Get-Item (Join-Path $dir 'sky-isle-park-offline.html')).Length
Write-Output ("OK offline bytes: " + $len)