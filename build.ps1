# Build single-file offline park HTML from index.html + three.module.js + addons + assets.js
$dir = 'D:\LLM\dsh-workspace\default-workspace\sky-isle-park'
$pkg = "$dir\assets-src\pkgtest"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$html = [System.IO.File]::ReadAllText("$dir\index.html")
$three = [System.IO.File]::ReadAllText("$dir\three.module.js")
$assets = [System.IO.File]::ReadAllText("$dir\assets.js")
# 前置检查：依赖文件必须存在，报错友好
$deps = @('index.html', 'three.module.js', 'assets.js', "$pkg\BufferGeometryUtils.js", "$pkg\GLTFLoader.js", "$pkg\SkeletonUtils.js")
foreach ($f in $deps) {
  $full = if ([System.IO.Path]::IsPathRooted($f)) { $f } else { Join-Path $dir $f }
  if (-not (Test-Path -LiteralPath $full)) { Write-Output "MISSING DEP: $full"; exit 1 }
}
# 归一化 CRLF → LF（后续 Replace 依赖 LF）
$html = $html -replace "`r`n", "`n"
$three = $three -replace "`r`n", "`n"
$assets = $assets -replace "`r`n", "`n"

# 1) three: trailing export{...} -> const THREE = {...}
$three = [regex]::Replace($three, 'export\s*\{([^}]+)\}\s*;\s*$', 'const THREE = {$1};')
if ($three -notmatch 'const THREE = \{') { Write-Output 'THREE BINDING FAILED'; exit 1 }

# 2) addons: import{...} from 'three' -> const {...} = THREE;  (same module scope)
function InlineAddon($path, $exportName, $exportIds) {
  $t = [System.IO.File]::ReadAllText($path)
  # wrap in IIFE: import-from-three -> destructure THREE; export -> window.X = ...
  $t = [regex]::Replace($t, 'import\s*\{([^}]*)\}\s*from\s*''three'';', {
    param($m) 'const { ' + $m.Groups[1].Value + ' } = THREE;'
  })
  $t = [regex]::Replace($t, 'import\s*\{\s*toTrianglesDrawMode\s*\}\s*from\s*''\.\./utils/BufferGeometryUtils\.js'';\s*', 'const { toTrianglesDrawMode } = window.__BGU;')
  # strip ES exports: "export function/class X" -> plain decl; trailing "export { ... };" -> drop
  $t = [regex]::Replace($t, 'export\s+(function|class|const|let|var)\s', '$1 ')
  $t = [regex]::Replace($t, 'export\s*\{[^}]*\}\s*;?\s*', '')
  $t = "(function () {`n" + $t + "`nwindow.$exportName = { " + ($exportIds -join ', ') + " };`n})();`n"
  return $t
}
$bgu = InlineAddon "$pkg\BufferGeometryUtils.js" '__BGU' @('mergeGeometries','mergeVertices','mergeAttributes','interleaveAttributes','toTrianglesDrawMode','computeMorphedAttributes','estimateBytesUsed','deepCloneAttribute')
$gltf = InlineAddon "$pkg\GLTFLoader.js" 'GLTFLoader' @('GLTFLoader')
$skel = InlineAddon "$pkg\SkeletonUtils.js" 'SkeletonUtils' @('clone','retargetClip')
if ($gltf -notmatch 'window.GLTFLoader') { Write-Output 'GLTFLoader INLINE FAILED'; exit 1 }

# 3) assemble module script
$modTag = '<script type="module">'
$bundle = $three + "`n" + $bgu + "`n" + $gltf + "`n" + $skel + "`n"
$html = $html.Replace($modTag, $modTag + "`n" + $bundle)

# 4) drop importmap + bare import line
$i = $html.IndexOf('<script type="importmap">')
$j = $html.IndexOf('</script>', $i) + '</script>'.Length
$html = $html.Remove($i, $j - $i)
$html = $html.Replace("import * as THREE from 'three';`n", '')

# 5) assets before module
$html = $html.Replace($modTag, '<script>' + "`n" + $assets + "`n</script>`n" + $modTag)

# 5.5) 组装后断言：防静默产出残缺交付物
if ($html -match "import\s*\*\s*as\s+THREE\s+from\s*'three'") { Write-Output 'ASSERT FAILED: bare THREE import leftover'; exit 1 }
if ($html -match '<script type="importmap">') { Write-Output 'ASSERT FAILED: importmap leftover'; exit 1 }
if ($html -notmatch 'window\.GLTFLoader\s*=\s*\{') { Write-Output 'ASSERT FAILED: GLTFLoader binding missing'; exit 1 }
if ($html -notmatch '__ASSETS') { Write-Output 'ASSERT FAILED: assets not inlined'; exit 1 }
# 内联内容不得含会截断 script 标签的序列（index.html 自身除外——其 </script> 属预期）
foreach ($part in @(@('three', $three), @('bgu', $bgu), @('gltf', $gltf), @('skel', $skel), @('assets', $assets))) {
  if ($part[1] -match '(?i)</script|<!--') { Write-Output ("ASSERT FAILED: script-breaking sequence in " + $part[0]); exit 1 }
}

[System.IO.File]::WriteAllText("$dir\sky-isle-park-offline.html", $html, $utf8NoBom)
Write-Output ("offline: " + (Get-Item "$dir\sky-isle-park-offline.html").Length)

# 6) diag copy：与正式离线页保持一致的干净副本（不再注入额外 animate 驱动；
#    animate() 自身已用 requestAnimationFrame 循环，重复调用会叠加多条 rAF 导致页面卡死）
[System.IO.File]::WriteAllText("$dir\_diag_offline.html", $html, $utf8NoBom)
Write-Output ("diag: " + (Get-Item "$dir\_diag_offline.html").Length)