<#
  Motion Work Recorder 2.2  -  sends work entries from this laptop to the Live Work Board in Motion Universe.

  Records:  which listed work app, site or file is in use (rules.json), work files that were saved (name, size, SHA-256 fingerprint),
            and pictures of listed work windows only. WhatsApp pictures are blurred here, before they are saved.
  Never:    keystrokes, clipboard, passwords, message text, chat names, email subjects, sound, camera, whole-screen pictures,
            how long anything was used, idle time, or any app or site that is not listed in rules.json.
  Always visible: tray icon with Pause, waiting pictures and the full local log. No admin rights. Plain script, nothing to compile.
#>
param([switch]$Install, [switch]$Uninstall, [switch]$Restart, [switch]$SelfTest, [switch]$LogicOnly)
$ErrorActionPreference = 'Stop'
$VERSION = '2.2'
$API = 'https://namzpdkocxmgoxkqjizf.supabase.co'
$PUBLIC_KEY = 'sb_publishable_ENk87UA8O5EH31SNhwSK4w_Yexuk7nm'   # public by design; the board key below is the real check
$BOARD = 'https://motioneducation-cmyk.github.io/crm/universe/work/'
$Here = $PSScriptRoot; $LQ = [string][char]0x201C; $RQ = [string][char]0x201D
$Rules = [IO.File]::ReadAllText((Join-Path $Here 'rules.json')) | ConvertFrom-Json

# ---------------------------------------------------------------- decisions (no Windows calls here, so they can be tested anywhere)
function Test-Personal([string]$text) { foreach ($w in $Rules.personalWords) { if ($text -match $w) { return $true } } return $false }
function Protect-Text([string]$t) {
  $t = $t -replace '[\w.+-]+@[\w-]+\.[\w.-]+', '[email hidden]'
  $t = $t -replace '(?<![\w/])\+?(?:\d[\s-]?){9,}\d(?![\w/])', '[number hidden]'
  $t = ($t -replace '\s+', ' ').Trim(); if ($t.Length -gt 160) { $t = $t.Substring(0, 160) }; return $t }
function Get-Project($rule, [string]$text) {
  if ($rule -and $rule.project) { return $rule.project }
  foreach ($p in $Rules.projects) { if ($text -match $p.match) { return $p.project } } return 'General' }
function Get-CleanUrl([string]$raw) {   # https address without query, fragment or sign-in details; $null when it is not a web address
  $raw = $raw.Trim(); if (-not $raw -or $raw -match '\s') { return $null }
  if ($raw -notmatch '^[a-z][a-z0-9+.-]*://') { $raw = 'https://' + $raw }
  $u = $null; if (-not [Uri]::TryCreate($raw, [UriKind]::Absolute, [ref]$u)) { return $null }
  if ($u.Scheme -notin 'https', 'http' -or $u.Host -notmatch '\.[a-z]{2,}$') { return $null }
  return 'https://' + $u.Host.ToLower() + $u.AbsolutePath }
function Find-SiteRule([string]$url) {
  if (-not $url) { return $null }; $u = [Uri]$url
  foreach ($s in $Rules.sites) {
    if ($u.Host -ne $s.host -and $u.Host -ne ('www.' + $s.host)) { continue }
    if ($s.path) { $p = $s.path.TrimEnd('/'); if ($u.AbsolutePath -ne $p -and -not $u.AbsolutePath.StartsWith($p + '/')) { continue } }
    return $s } return $null }
function Find-AppRule([string]$process) { foreach ($a in $Rules.apps) { if ($process -like $a.process) { return $a } } return $null }
function Get-CleanTitle([string]$t) {
  $t = $t -replace '^\(\d+\)\s*', '' -replace '\s+[-\u2013\u2014]\s+(Google Chrome|Microsoft.? Edge|Google (Sheets|Slides|Docs|Forms)|PowerPoint|Excel|Word|Visual Studio Code|CorelDRAW.*|Claude|ChatGPT)$', ''
  $t = $t -replace '\s+[-\u2013\u2014]\s+(Google (Sheets|Slides|Docs|Forms)|Claude|ChatGPT)$', ''; return Protect-Text $t }
$Pinned = @($Rules.claudeChats.pinned)
# one window -> one entry, or $null for "write nothing"
function Get-WindowEntry([string]$process, [string]$title, [string]$url) {
  $rule = $null; $clean = $null
  if ($Rules.browsers -contains $process) { $clean = Get-CleanUrl $url; $rule = Find-SiteRule $clean } else { $rule = Find-AppRule $process }
  if (-not $rule -or $rule.ignore) { return $null }
  if (Test-Personal "$title $clean") { return $null }
  $name = if ($rule.title) { Get-CleanTitle $title } else { '' }
  if ($name -and $name -in 'Claude', 'ChatGPT', 'New chat', $rule.app) { $name = '' }
  $shot = [bool]($rule.shot -and -not ($rule.noShot -and $clean -and ([Uri]$clean).AbsolutePath -match $rule.noShot))
  if ($rule.chats) { $mine = @($Pinned | Where-Object { $name -and ($_ -eq $name -or $_.StartsWith("$name ")) }).Count -gt 0 -and $name -notmatch $Rules.claudeChats.never; if (-not $mine) { $name = ''; $shot = $false } }
  $text = if ($name) { "Opened ${LQ}$name${RQ} in $($rule.app)" } else { "Used $($rule.app)" }
  $tech = [ordered]@{ app = $rule.app; process = $process }
  if ($clean) { $tech.address = if ($rule.link) { $clean } else { ([Uri]$clean).Host } }
  return @{ key = "$($rule.app)|$name"; shot = $shot; part = [string]$rule.part; chats = [bool]$rule.chats; blur = [bool]$rule.blur; browser = [bool]$clean; app = $rule.app; name = $name
    entry = [ordered]@{ kind = 'app'; title = $text; project = (Get-Project $rule "$name $clean"); link = $(if ($rule.link) { $clean } else { $null }); tech = $tech } } }
function Test-WorkFile([string]$path) {
  $f = $Rules.files; $name = [IO.Path]::GetFileName(($path -replace "\\", "/")); $ext = [IO.Path]::GetExtension($path).TrimStart('.').ToLower()
  if ($name.StartsWith('~') -or $name.StartsWith('.') -or $f.types -notcontains $ext) { return $false }
  if ($path -match $f.skipFolders -or (Test-Personal ($path -replace '[_-]', ' '))) { return $false }
  return [bool]($path -replace '^.*?\\(Documents|Desktop|Downloads)\\', '' | Where-Object { ($_ -replace '_', ' ') -match $f.onlyIfNamed -or $_ -match $f.onlyIfNamed }) }
function Get-Size([long]$b) { if ($b -ge 1MB) { '{0:0.0} MB' -f ($b / 1MB) } else { '{0:0} KB' -f [Math]::Max(1, $b / 1KB) } }
function Get-Sha([string]$path) {
  $s = [IO.File]::Open($path, 'Open', 'Read', 'ReadWrite'); try { $h = [Security.Cryptography.SHA256]::Create(); return -join ($h.ComputeHash($s) | ForEach-Object { $_.ToString('x2') }) } finally { $s.Dispose() } }
function Get-FileEntry([string]$path, [string]$sha) {
  $i = Get-Item -LiteralPath $path; $n = Protect-Text $i.Name
  return [ordered]@{ kind = 'file'; title = "Saved ${LQ}$n${RQ}"; project = (Get-Project $null ($path -replace '_', ' ')); link = $null
    tech = [ordered]@{ file = $n; size = (Get-Size $i.Length); bytes = $i.Length; file_sha256 = $sha; saved_at = $i.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') } } }
if ($LogicOnly) { return }

# ---------------------------------------------------------------- this laptop
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes, System.Security
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Text; using System.Drawing; using System.Runtime.InteropServices;
public static class Win {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public static string Title(IntPtr h) { var s = new StringBuilder(1024); GetWindowText(h, s, 1024); return s.ToString(); }
  // the window's own content only: windows and notifications lying on top of it are not in the picture
  public static Bitmap Picture(IntPtr h) { RECT r; if (!GetWindowRect(h, out r)) return null; int w = r.R - r.L, t = r.B - r.T; if (w < 200 || t < 200) return null;
    var b = new Bitmap(w, t); using (var g = Graphics.FromImage(b)) { var dc = g.GetHdc(); bool ok = PrintWindow(h, dc, 2); g.ReleaseHdc(dc); if (!ok) { b.Dispose(); return null; } } return b; }
}
'@
[void][Win]::SetProcessDPIAware()
$Data = Join-Path $env:LOCALAPPDATA 'MotionWorkRecorder'; $Hold = Join-Path $Data 'waiting-pictures'; $Up = Join-Path $Data 'upload'
$Data, $Hold, $Up | ForEach-Object { [void](New-Item -ItemType Directory -Force $_) }
$KeyFile = Join-Path $Data 'key.dat'; $QueueFile = Join-Path $Data 'queue.jsonl'; $StateFile = Join-Path $Data 'state.json'; $LogFile = Join-Path $Data 'log.txt'
$Startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Motion Work Recorder.lnk'
$Me = Join-Path $Here 'WorkRecorder.ps1'
$UTF8 = New-Object Text.UTF8Encoding($false)
$RulesFile = Join-Path $Here 'rules.json'; $CodeSha = Get-Sha $Me; $RulesSha = Get-Sha $RulesFile   # taken at start: what is running, not what is on disk
function Write-Log([string]$m) { try { if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 2MB) { Move-Item -Force $LogFile "$LogFile.old" }; [IO.File]::AppendAllText($LogFile, (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m + "`r`n", $UTF8) } catch {} }
function Get-Key { if (-not (Test-Path $KeyFile)) { return $null }   # stored encrypted for this Windows user
  $b = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($KeyFile), $null, 'CurrentUser'); return $UTF8.GetString($b) }
function Send-Entries($key, $list) {
  $info = @{ version = $VERSION; code_sha256 = $CodeSha }
  $body = ConvertTo-Json -Depth 8 -Compress -InputObject @{ p_key = $key; p_entries = @($list); p_info = $info }
  return Invoke-RestMethod -Method Post -Uri "$API/rest/v1/rpc/mw_ingest" -Headers @{ apikey = $PUBLIC_KEY } -ContentType 'application/json; charset=utf-8' -Body $UTF8.GetBytes($body) -TimeoutSec 12 -DisableKeepAlive }
function Start-Recorder { Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File `"$Me`"" }
function Stop-Others { Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.Contains($Me) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }

function Get-BrowserPage([IntPtr]$h) {   # address and page area of the front tab; $null in a private window or while the address is being typed
  $A = [Windows.Automation.AutomationElement]; $C = [Windows.Automation.ControlType]; $root = $A::FromHandle($h)
  if ($root.Current.Name -match 'Incognito|InPrivate|Guest') { return $null }
  $edit = $root.FindFirst('Descendants', (New-Object Windows.Automation.AndCondition((New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty, $C::Edit)), (New-Object Windows.Automation.PropertyCondition($A::NameProperty, 'Address and search bar')))))
  if (-not $edit -or $edit.Current.HasKeyboardFocus) { return $null }
  $url = $edit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
  return @{ url = $url; root = $root } }
function Get-PageArea([IntPtr]$h) {   # the page itself, by the name Chrome gives that part of its window; $null when unsure, and then no picture is taken
  $A = [Windows.Automation.AutomationElement]; $by = { param($n) New-Object Windows.Automation.PropertyCondition($A::ClassNameProperty, $n) }
  $v = $A::FromHandle($h).FindFirst('Descendants', (& $by 'MultiContentsView')); if (-not $v) { return $null }
  if ($v.FindAll('Descendants', (& $by 'Chrome_WidgetWin_1')).Count -ne 1) { return $null }   # two pages side by side: the other one may be private
  $b = $v.Current.BoundingRectangle; $w = New-Object Win+RECT; [void][Win]::GetWindowRect($h, [ref]$w)
  if ($b.IsEmpty -or $b.Width -lt 200 -or $b.Y - $w.T -lt 40) { return $null }
  return New-Object Drawing.Rectangle([int]$b.X, [int]$b.Y, [int]$b.Width, [int]$b.Height) }
function Get-PartArea([IntPtr]$h, [string]$id) {   # one named part of a page, for example the open chat without the list of other chats
  $A = [Windows.Automation.AutomationElement]; $e = $A::FromHandle($h).FindFirst('Descendants', (New-Object Windows.Automation.PropertyCondition($A::AutomationIdProperty, $id))); if (-not $e) { return $null }
  $b = $e.Current.BoundingRectangle; if ($b.IsEmpty -or $b.Width -lt 200 -or $b.Height -lt 150) { return $null }; return New-Object Drawing.Rectangle([int]$b.X, [int]$b.Y, [int]$b.Width, [int]$b.Height) }
function Get-PinnedChats([IntPtr]$h) {   # names under "Pinned" in Claude's sidebar; empty when the sidebar is closed
  $A = [Windows.Automation.AutomationElement]; $C = [Windows.Automation.ControlType]; $is = { param($t) New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty, $t) }
  $in = $false; $names = @(); foreach ($e in $A::FromHandle($h).FindAll('Descendants', (New-Object Windows.Automation.OrCondition((& $is $C::Button), (& $is $C::Hyperlink))))) { $n = $e.Current.Name; $link = $e.Current.ControlType -eq $C::Hyperlink
    if (-not $in) { if (-not $link -and $n -eq 'Pinned') { $in = $true }; continue }
    if ($link) { if ($n) { $names += $n } } elseif ($n -notmatch '^(More options for|Toggle sessions for) ') { break } }
  return $names }
function Save-Picture([IntPtr]$h, $area, [string]$file, [string]$cover) {   # $area = the page itself, so tab names, bookmarks and the address bar are cut off
  $src = [Win]::Picture($h); if (-not $src) { return $null }
  try {
    $r = New-Object Win+RECT; [void][Win]::GetWindowRect($h, [ref]$r); $cut = New-Object Drawing.Rectangle(0, 0, $src.Width, $src.Height)
    if ($area) { $cut.Intersect((New-Object Drawing.Rectangle([int]($area.X - $r.L), [int]($area.Y - $r.T), [int]$area.Width, [int]$area.Height))) }
    if ($cut.Width -lt 200 -or $cut.Height -lt 150) { return $null }
    $seen = @{}; for ($i = 1; $i -lt 12; $i++) { for ($j = 1; $j -lt 12; $j++) { $seen[$src.GetPixel($cut.X + [int]($cut.Width * $i / 12), $cut.Y + [int]($cut.Height * $j / 12)).ToArgb()] = 1 } }
    if ($seen.Count -lt 3) { return $null }   # blank picture
    $w = [Math]::Min([int]$Rules.screenshots.maxWidth, $cut.Width); $t = [int]($cut.Height * $w / $cut.Width)
    $out = New-Object Drawing.Bitmap($w, $t); $g = [Drawing.Graphics]::FromImage($out); $g.InterpolationMode = 'HighQualityBicubic'
    if ($cover) {   # shrink to 40 dots across and stretch back: the words are gone, not just covered
      $tw = 40; $th = [Math]::Max(8, [int](40 * $cut.Height / $cut.Width)); $tiny = New-Object Drawing.Bitmap($tw, $th); $q = [Drawing.Graphics]::FromImage($tiny); $q.InterpolationMode = 'HighQualityBicubic'
      $q.DrawImage($src, (New-Object Drawing.Rectangle(0, 0, $tw, $th)), $cut, 'Pixel'); $q.Dispose()
      $g.DrawImage($tiny, (New-Object Drawing.Rectangle(0, 0, $w, $t)), (New-Object Drawing.Rectangle(0, 0, $tw, $th)), 'Pixel'); $tiny.Dispose()
      $bar = New-Object Drawing.Rectangle(0, [int]($t / 2 - 40), $w, 80); $g.FillRectangle((New-Object Drawing.SolidBrush([Drawing.Color]::FromArgb(215, 12, 20, 38))), $bar)
      $fmt = New-Object Drawing.StringFormat; $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
      $g.DrawString($cover, (New-Object Drawing.Font('Segoe UI', 24, [Drawing.FontStyle]::Bold, [Drawing.GraphicsUnit]::Pixel)), [Drawing.Brushes]::White, [Drawing.RectangleF]$bar, $fmt)
    } else { $g.DrawImage($src, (New-Object Drawing.Rectangle(0, 0, $w, $t)), $cut, 'Pixel') }
    $g.Dispose()
    $enc = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $p = New-Object Drawing.Imaging.EncoderParameters(1); $p.Param[0] = New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality, [long]62)
    $out.Save($file, $enc, $p); $out.Dispose(); return @{ width = $w; height = $t }
  } finally { $src.Dispose() } }

function Get-Look([string]$file) {   # 24 x 24 dots, to tell whether the page has changed
  $b = New-Object Drawing.Bitmap($file); try { return @(for ($i = 0; $i -lt 24; $i++) { for ($j = 0; $j -lt 24; $j++) { $c = $b.GetPixel([int](($i + 0.5) * $b.Width / 24), [int](($j + 0.5) * $b.Height / 24)); [int]$c.R + $c.G + $c.B } }) } finally { $b.Dispose() } }

if ($Uninstall) { Stop-Others; Remove-Item $Startup, $KeyFile -Force -ErrorAction SilentlyContinue
  [void][Windows.Forms.MessageBox]::Show('The recorder is stopped and will not start again. Also press Disconnect for this laptop on the board.', 'Motion Work Recorder'); return }

if ($Restart) { Stop-Others; Start-Sleep 1; Start-Recorder; return }

if ($SelfTest) {   # writes selftest.txt next to this script; sends nothing
  $o = @("Motion Work Recorder $VERSION self-test $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')", "PowerShell $($PSVersionTable.PSVersion)"); $n = 0
  $check = { param($name, $code) try { $v = & $code; if ($v) { "PASS  $name  $v" } else { "FAIL  $name" } } catch { "FAIL  $name  $($_.Exception.Message)" } }
  $o += & $check 'Key can be stored and read' { $b = [Security.Cryptography.ProtectedData]::Protect($UTF8.GetBytes('abc'), $null, 'CurrentUser'); $UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($b, $null, 'CurrentUser')) -eq 'abc' }
  $o += & $check 'Front window can be read' { [Win]::GetForegroundWindow() -ne [IntPtr]::Zero }
  $o += & $check 'Server can be reached (made-up key is refused)' { try { [void](Send-Entries 'self-test' @()); $false } catch { $_.Exception.Response -ne $null } }
  $br = @(Get-Process chrome, msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }) | Select-Object -First 1
  if ($br) {
    $o += & $check 'Browser address can be read' { $p = Get-BrowserPage $br.MainWindowHandle; if ($p) { 'host only: ' + ([Uri](Get-CleanUrl $p.url)).Host } }
    $o += & $check 'Page area can be found' { $a = Get-PageArea $br.MainWindowHandle; if ($a) { "$([int]$a.Width) x $([int]$a.Height)" } }
    $o += & $check 'Picture can be taken (deleted at once)' { $f = Join-Path $Data 'test.jpg'; $a = Get-PageArea $br.MainWindowHandle; if (-not $a) { throw 'page area unknown' }; $s = Save-Picture $br.MainWindowHandle $a $f; $k = (Get-Item $f).Length; Remove-Item $f; "$($s.width) x $($s.height), $(Get-Size $k)" }
    $o += & $check 'A changed page can be told from an unchanged one' { $f = Join-Path $Data 'test.jpg'; [void](Save-Picture $br.MainWindowHandle (Get-PageArea $br.MainWindowHandle) $f ''); $l = Get-Look $f; Remove-Item $f; $l.Count -eq 576 }
    $o += & $check 'Blurred picture can be made (deleted at once)' { $f = Join-Path $Data 'test.jpg'; $s = Save-Picture $br.MainWindowHandle (Get-PageArea $br.MainWindowHandle) $f 'Test: hidden for privacy'; $k = (Get-Item $f).Length; Remove-Item $f; "$($s.width) x $($s.height), $(Get-Size $k)" }
  } else { $o += 'SKIP  Browser checks: open Chrome and run again' }
  $o += 'INFO  apps with a window: ' + ((Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.ProcessName } | Sort-Object -Unique) -join ', ')
  $cw = @(Get-Process claude -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }) | Select-Object -First 1
  if ($cw) { $h = $cw.MainWindowHandle; [void]@(Get-PinnedChats $h); Start-Sleep 3
    $o += & $check 'Claude: pinned chats can be read' { $l = @(Get-PinnedChats $h); if ($l.Count) { "$($l.Count) found" } }
    $o += & $check 'Claude: picture of the chat without the sidebar (deleted at once)' { $a = Get-PartArea $h 'main-content'; if (-not $a) { throw 'chat area unknown' }; $f = Join-Path $Data 'test.jpg'; $s = Save-Picture $h $a $f ''; $k = (Get-Item $f).Length; Remove-Item $f; "$($s.width) x $($s.height), $(Get-Size $k)" }
  } else { $o += 'SKIP  Claude checks: Claude is not open' }
  [IO.File]::WriteAllLines((Join-Path $Here 'selftest.txt'), $o, $UTF8); return }

if ($Install) {
  # the key is made here and never leaves this laptop except to sign in; the board is given only its SHA-256
  $r = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($r); $k = -join ($r | ForEach-Object { $_.ToString('x2') })
  $kh = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($UTF8.GetBytes($k)) | ForEach-Object { $_.ToString('x2') })
  Start-Process ($BOARD + '#connect=recorder.' + $kh)
  Write-Host "`n  Motion Work Recorder`n`n  Your browser has opened the Live Work Board. Sign in if asked, then press Connect.`n  This window finishes by itself. Close it to cancel.`n"
  $ok = $false; for ($i = 0; $i -lt 150 -and -not $ok; $i++) { Start-Sleep 4; try { [void](Send-Entries $k @()); $ok = $true } catch { Write-Host '.' -NoNewline } }
  if (-not $ok) { [void][Windows.Forms.MessageBox]::Show('Not connected within 10 minutes. Run "1 Install.cmd" again when you are ready.', 'Motion Work Recorder'); return }
  [IO.File]::WriteAllBytes($KeyFile, [Security.Cryptography.ProtectedData]::Protect($UTF8.GetBytes($k), $null, 'CurrentUser')); $k = $null
  Stop-Others
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($Startup); $s.TargetPath = 'powershell.exe'; $s.WindowStyle = 7
  $s.Arguments = "-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File `"$Me`""; $s.WorkingDirectory = $Here; $s.Save()
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -STA -File `"$Me`" -SelfTest"
  Start-Recorder
  [void][Windows.Forms.MessageBox]::Show("Connected. The recorder is running (icon near the clock) and starts with Windows.", 'Motion Work Recorder'); return }

# ---------------------------------------------------------------- running
$mutex = New-Object Threading.Mutex($false, 'Local\MotionWorkRecorder'); try { if (-not $mutex.WaitOne(20000)) { return } } catch [Threading.AbandonedMutexException] {}
$Key = Get-Key; if (-not $Key) { [void][Windows.Forms.MessageBox]::Show('Not connected yet. Run "1 Install.cmd" first.', 'Motion Work Recorder'); return }
$S = @{ seen = @{}; files = @{}; since = [DateTime]::UtcNow.ToString('o'); shotDay = ''; shots = 0; paused = $false; off = $false }
if (Test-Path $StateFile) { try { $j = [IO.File]::ReadAllText($StateFile) | ConvertFrom-Json
  foreach ($m in 'seen', 'files') { foreach ($p in $j.$m.PSObject.Properties) { $S[$m][$p.Name] = $p.Value } }
  foreach ($m in 'shotDay', 'shots', 'paused', 'off') { $S[$m] = $j.$m }
  $S.since = if ($j.since -is [DateTime]) { $j.since.ToUniversalTime().ToString('o') } else { [string]$j.since } } catch { Write-Log 'State file was unreadable; started fresh' } }
$Queue = New-Object Collections.ArrayList
if (Test-Path $QueueFile) { foreach ($l in [IO.File]::ReadAllLines($QueueFile)) { if ($l) { try { [void]$Queue.Add(($l | ConvertFrom-Json)) } catch {} } } }
function Save-State { $old = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - 172800; foreach ($k in @($S.seen.Keys)) { if ([long]$S.seen[$k] -lt $old) { $S.seen.Remove($k) } }
  [IO.File]::WriteAllText($StateFile, (ConvertTo-Json $S -Depth 5 -Compress), $UTF8) }
function Save-Queue { [IO.File]::WriteAllLines($QueueFile, [string[]]@($Queue | ForEach-Object { ConvertTo-Json $_ -Depth 8 -Compress }), $UTF8) }
function Add-Entry($e) { $e.id = [Guid]::NewGuid().ToString(); if (-not $e.at) { $e.at = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ') }; [void]$Queue.Add([pscustomobject]$e); Save-Queue; Write-Log "$($e.kind): $($e.title)" }
function Test-Due([string]$k, [double]$hours) { $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds(); if ($S.seen[$k] -and $now - [long]$S.seen[$k] -lt $hours * 3600) { return $false }; $S.seen[$k] = $now; return $true }

$script:last = ''; $script:seen = ''; $script:current = ''; $script:open = $null; $script:busy = $false; $script:n = 0; $script:retry = 0
$script:notes = @{}
function Write-Note([string]$proc, [string]$why) {   # skipped.txt stays on this laptop: app name and reason, never a title or an address
  $k = "$proc|$why"; $n = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds(); if ($script:notes[$k] -and $n - $script:notes[$k] -lt 300) { return }; $script:notes[$k] = $n
  $f = Join-Path $Here 'skipped.txt'; $old = @(); if (Test-Path $f) { $old = @([IO.File]::ReadAllLines($f) | Select-Object -Last 150) }; [IO.File]::WriteAllLines($f, [string[]]($old + ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + "  $proc  $why")), $UTF8) }
function Test-Same($w, [IntPtr]$h) {   # is this window still showing the same listed page or app? A changing title alone does not matter
  $t = [Win]::Title($h); $u = ''; if ($w.browser) { $p = Get-BrowserPage $h; if (-not $p) { return $false }; $u = $p.url }
  $x = Get-WindowEntry $w.entry.tech.process $t $u; return [bool]($x -and $x.key -eq $w.key -and $x.shot) }
$script:same = 0
function Watch-Window {
  $h = [Win]::GetForegroundWindow(); if ($h -eq [IntPtr]::Zero) { return }
  [uint32]$p = 0; [void][Win]::GetWindowThreadProcessId($h, [ref]$p); $proc = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName; if (-not $proc) { return }
  if ($Rules.browsers -notcontains $proc -and -not (Find-AppRule $proc)) { $script:last = ''; $script:seen = ''; $script:current = ''; Write-Note $proc 'app is not on the list'; return }
  $title = [Win]::Title($h); $now = "$h|$title"
  if ($now -ne $script:last) { $script:same = if ("$($script:last)".StartsWith("$h|")) { $script:same + 1 } else { 0 }; $script:last = $now; if ($script:same -lt 2) { return } }   # wait for a second look; a title that keeps changing counts after the third
  if ($now -eq $script:seen) { if ($script:open) { Add-Picture $script:open $h $title $true }; return }   # still on the same page: a new picture now and then, if it looks different
  $url = ''; $page = $null; if ($Rules.browsers -contains $proc) { $page = Get-BrowserPage $h; if (-not $page) { Write-Note $proc 'address not readable, being typed, or a private window'; return }; $url = $page.url }
  if ($proc -eq 'claude' -or $url -match '^(https://)?claude\.ai/') { $l = @(Get-PinnedChats $h); if ($l.Count) { $script:Pinned = $l } }
  $script:seen = $now; $script:open = $null; $w = Get-WindowEntry $proc $title $url; if (-not $w) { $script:current = ''; Write-Note $proc $(if (Test-Personal "$title $url") { 'left out: personal word' } else { 'site is not on the list' }); return }; $script:open = $w
  if ($w.key -eq $script:current) { return }; $script:current = $w.key   # every switch to another page or app is its own entry, also when coming back
  Add-Entry $w.entry; Add-Picture $w $h $title $false }
$script:look = @{}
function Redo-Picture($w) { $S.seen["picture|$($w.key)"] = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - $Rules.screenshots.samePageMinutes * 60 + 20 }   # a failed picture is tried again after 20 seconds
function Add-Picture($w, [IntPtr]$h, [string]$title, [bool]$again) {
  $day = Get-Date -Format 'yyyy-MM-dd'; if ($S.shotDay -ne $day) { $S.shotDay = $day; $S.shots = 0 }
  if (-not $Rules.screenshots.on -or -not $w.shot -or $S.shots -ge $Rules.screenshots.perDay -or -not (Test-Due "picture|$($w.key)" ($Rules.screenshots.samePageMinutes / 60))) { return }
  if (-not (Test-Same $w $h)) { Write-Note $w.app 'no picture: the page changed'; Redo-Picture $w; return }
  $area = $null; if ($w.browser) { $area = Get-PageArea $h; if (-not $area) { Write-Note $w.app 'no picture: page area not found, or two pages side by side'; Redo-Picture $w; return } }   # page not found: no picture, rather than one with tab names
  if ($w.part) { $area = Get-PartArea $h $w.part; if (-not $area) { Write-Note $w.app 'no picture: chat area not found'; Redo-Picture $w; return } }
  $name = (Get-Date -Format 'HH.mm.ss') + ' ' + (($w.app + ' ' + $w.name) -replace '[^\w .-]', '').Trim(); if ($name.Length -gt 80) { $name = $name.Substring(0, 80).Trim() }
  $jpg = Join-Path $Hold "$name.jpg"; $cover = if ($w.blur) { "$($w.app): chats are hidden for privacy" } else { '' }; $dim = Save-Picture $h $area $jpg $cover; if (-not $dim) { Write-Note $w.app 'no picture: Windows gave a blank picture'; Redo-Picture $w; return }
  if (-not (Test-Same $w $h)) { Remove-Item -LiteralPath $jpg; Write-Note $w.app 'no picture: the page changed'; Redo-Picture $w; return }    # the page changed while the picture was taken
  $new = Get-Look $jpg; $old = $script:look[$w.key]; $script:look[$w.key] = $new
  if ($again -and $old) { $diff = 0; for ($i = 0; $i -lt $new.Count; $i++) { if ([Math]::Abs($new[$i] - $old[$i]) -gt 60) { $diff++ } }; if ($diff -lt 12) { Remove-Item -LiteralPath $jpg; return } }   # nothing new on the page
  $S.shots++; $what = if ($w.name) { "${LQ}$($w.name)${RQ} in $($w.app)" } else { $w.app }
  $meta = @{ entry = @{ kind = 'screen'; title = "Screen: $what"; project = $w.entry.project; link = $null; tech = @{ app = $w.app; width = $dim.width; height = $dim.height } }; app = $w.app; at = $(if ($again) { [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ') } else { $w.entry.at }); blur = $w.blur }
  [IO.File]::WriteAllText("$jpg.json", (ConvertTo-Json $meta -Depth 6), $UTF8) }
function Release-Pictures {
  foreach ($m in Get-ChildItem -LiteralPath $Hold -Filter '*.json') {
    if ($m.LastWriteTimeUtc -gt [DateTime]::UtcNow.AddMinutes(-$Rules.screenshots.holdMinutes)) { continue }
    $jpg = $m.FullName.Substring(0, $m.FullName.Length - 5); $meta = [IO.File]::ReadAllText($m.FullName) | ConvertFrom-Json
    if (Test-Path -LiteralPath $jpg) { $sha = Get-Sha $jpg; $e = [ordered]@{ kind = 'screen'; title = $meta.entry.title; project = $meta.entry.project; link = $null
        tech = [ordered]@{ app = $meta.entry.tech.app; image_sha256 = $sha; width = $meta.entry.tech.width; height = $meta.entry.tech.height; bytes = (Get-Item -LiteralPath $jpg).Length; blurred = $(if ($meta.blur) { 'On the laptop, before upload' } else { $null }) }; at = [string]$meta.at }
      Move-Item -Force -LiteralPath $jpg (Join-Path $Up "$sha.jpg"); Add-Entry $e }
    else { Add-Entry ([ordered]@{ kind = 'withheld'; title = "A picture of $($meta.app) was held back before upload"; project = $meta.entry.project; link = $null; tech = @{ reason = 'Deleted from the waiting folder by the user' } }) }
    Remove-Item -LiteralPath $m.FullName } }
function Watch-Files {
  $start = [DateTime]::UtcNow; $since = [DateTime]::Parse($S.since, $null, 'RoundtripKind'); $home_ = $env:USERPROFILE
  $roots = @{ Documents = [Environment]::GetFolderPath('MyDocuments'); Desktop = [Environment]::GetFolderPath('Desktop'); Downloads = (Join-Path $home_ 'Downloads') }
  foreach ($r in $Rules.files.folders) { $dir = $roots[$r]; if (-not $dir -or -not (Test-Path $dir)) { continue }
    Get-ChildItem -LiteralPath $dir -Recurse -Depth 5 -File -ErrorAction SilentlyContinue | Where-Object { ($_.LastWriteTimeUtc -gt $since -or $_.CreationTimeUtc -gt $since) -and $_.Length -gt 0 -and $_.Length -lt 500MB -and (Test-WorkFile $_.FullName) } |
      ForEach-Object { if (-not $S.files[$_.FullName]) { $S.files[$_.FullName] = [pscustomobject]@{ sha = ''; at = 0; dirty = $true } } else { $S.files[$_.FullName].dirty = $true } } }
  $S.since = $start.ToString('o'); $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  foreach ($path in @($S.files.Keys)) { $f = $S.files[$path]; if (-not $f.dirty -or $now - $f.at -lt 1200) { continue }   # one entry per file per 20 minutes, always for the newest version
    if (-not (Test-Path -LiteralPath $path)) { $S.files.Remove($path); continue }
    try { $sha = Get-Sha $path } catch { continue }   # still being written: try again next time
    $f.dirty = $false; if ($sha -eq $f.sha) { continue }; $f.sha = $sha; $f.at = $now; Add-Entry (Get-FileEntry $path $sha) } }
function Sync-Board {
  if ($Queue.Count -gt 0 -or -not $script:contact -or ([DateTime]::UtcNow - $script:contact).TotalMinutes -ge 3) {   # something to send, or a sign of life every 3 minutes
    $batch = @($Queue | Select-Object -First 50); $r = Send-Entries $Key $batch; $done = @{}
    foreach ($e in @($r.entries)) { if ($e) { $done[$e.id] = 1; if ($e.error) { Write-Log "Refused: $($e.error)" }; if ($e.shot) { $sha = [IO.Path]::GetFileNameWithoutExtension($e.shot); [IO.File]::WriteAllText((Join-Path $Up "$sha.path"), $e.shot) } } }
    foreach ($e in $batch) { if ($done[$e.id]) { $Queue.Remove($e) } }; Save-Queue; $script:contact = [DateTime]::UtcNow }
  foreach ($m in Get-ChildItem -LiteralPath $Up -Filter '*.path') { $jpg = $m.FullName -replace '\.path$', '.jpg'; $to = [IO.File]::ReadAllText($m.FullName)
    if (Test-Path $jpg) { try { [void](Invoke-RestMethod -Method Post -Uri "$API/storage/v1/object/mw-shots/$to" -Headers @{ apikey = $PUBLIC_KEY; 'x-upsert' = 'false'; 'cache-control' = 'max-age=2592000' } -ContentType 'image/jpeg' -InFile $jpg -TimeoutSec 30 -DisableKeepAlive) }
      catch { $c = 0; try { $c = [int]$_.Exception.Response.StatusCode } catch {}; if (-not $c -or $c -ge 500 -or $m.CreationTimeUtc -gt [DateTime]::UtcNow.AddDays(-1)) { Write-Log "Picture upload will be tried again ($c)"; break } ; Write-Log "Picture upload given up ($c)" } }
    Remove-Item $m.FullName, $jpg -ErrorAction SilentlyContinue } }

$icon = New-Object Windows.Forms.NotifyIcon; $bmp = New-Object Drawing.Bitmap(32, 32)
function Set-Icon([bool]$on) { $g = [Drawing.Graphics]::FromImage($bmp); $g.Clear([Drawing.Color]::Transparent); $g.SmoothingMode = 'AntiAlias'
  $c = if ($on) { [Drawing.Color]::FromArgb(236, 30, 39) } else { [Drawing.Color]::Gray }; $b = New-Object Drawing.SolidBrush($c); $g.FillEllipse($b, 1, 1, 30, 30)
  $f = New-Object Drawing.Font('Segoe UI', 15, [Drawing.FontStyle]::Bold, [Drawing.GraphicsUnit]::Pixel); $g.DrawString('M', $f, [Drawing.Brushes]::White, 7, 6); $g.Dispose()
  $icon.Icon = [Drawing.Icon]::FromHandle($bmp.GetHicon()); $icon.Text = if ($on) { 'Motion Work Recorder: on' } else { 'Motion Work Recorder: paused' } }
$menu = New-Object Windows.Forms.ContextMenuStrip
$mPause = $menu.Items.Add('Pause recording'); [void]$menu.Items.Add('-')
$menu.Items.Add('Open my work board').add_Click({ Start-Process $BOARD })
$menu.Items.Add("Pictures waiting to upload (delete any you do not want)").add_Click({ Start-Process explorer.exe $Hold })
$menu.Items.Add('Everything recorded so far').add_Click({ if (Test-Path $LogFile) { Start-Process notepad.exe $LogFile } })
[void]$menu.Items.Add('-'); $menu.Items.Add('Stop until Windows restarts').add_Click({ Save-State; $icon.Visible = $false; [Windows.Forms.Application]::Exit() })
function Set-Pause([bool]$p) { $S.paused = $p; $mPause.Text = if ($p) { 'Resume recording' } else { 'Pause recording' }; Set-Icon (-not $p); Save-State }
$mPause.add_Click({ $p = -not $S.paused; if (-not $p) { $S.since = [DateTime]::UtcNow.ToString('o') }   # files saved while paused stay private
  Set-Pause $p; Add-Entry ([ordered]@{ kind = 'recorder'; title = $(if ($p) { 'Recorder paused' } else { 'Recorder resumed' }); project = 'Work board'; link = $null; tech = @{} }) })
$icon.ContextMenuStrip = $menu; $icon.Visible = $true
# "recording": false in rules.json stops recording until it is set back to true. Nothing done in between is picked up later.
$off = $Rules.recording -eq $false; $turned = if ($off -and -not $S.off) { 'Recorder paused' } elseif (-not $off -and $S.off) { 'Recorder resumed' } else { '' }
if ($turned) { $S.off = $off; $S.paused = $off; $S.since = [DateTime]::UtcNow.ToString('o') }
Set-Pause ([bool]$S.paused)
Add-Entry ([ordered]@{ kind = 'recorder'; title = $(if ($S.paused) { 'Recorder started, still paused' } else { 'Recorder started' }); project = 'Work board'; link = $null; tech = [ordered]@{ version = $VERSION; code_sha256 = $CodeSha; rules_sha256 = $RulesSha; windows = [Environment]::OSVersion.Version.ToString() } })
if ($turned) { Add-Entry ([ordered]@{ kind = 'recorder'; title = $turned; project = 'Work board'; link = $null; tech = [ordered]@{ rules_sha256 = $RulesSha } }) }

$last = Join-Path $Here 'selftest.txt'   # after an update, check this version once
if (-not (Test-Path $last) -or [IO.File]::ReadAllText($last) -notmatch "Recorder $([regex]::Escape($VERSION)) self-test") { Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File `"$Me`" -SelfTest" }
$timer = New-Object Windows.Forms.Timer; $timer.Interval = 5000
$script:contact = $null; $script:wait = 2; $script:tick = [DateTime]::UtcNow
$timer.add_Tick({ if ($script:busy) { return }; $script:busy = $true; $script:n++
  if (([DateTime]::UtcNow - $script:tick).TotalSeconds -gt 40) { $script:contact = $null; $script:retry = 0; $script:wait = 2; Write-Log 'Back after a break' }; $script:tick = [DateTime]::UtcNow   # the laptop was asleep: get in touch at once
  if (-not $S.paused) { if ($script:n % 24 -eq 1) { try { Watch-Files } catch { Write-Log "Files: $($_.Exception.Message)" } } }
  if ($script:n % 12 -eq 0) { try { if ((Get-Sha $Me) -ne $CodeSha -or (Get-Sha $RulesFile) -ne $RulesSha) {   # an updated script or rules file was put in place: start again with it
        $e = $null; [void][Management.Automation.Language.Parser]::ParseFile($Me, [ref]$null, [ref]$e); $null = [IO.File]::ReadAllText($RulesFile) | ConvertFrom-Json
        if (-not $e.Count) { Write-Log 'Updated files found; restarting'; Save-State; $icon.Visible = $false; Start-Recorder; [Windows.Forms.Application]::Exit(); return } } } catch { Write-Log "Update check: $($_.Exception.Message)" } }
  try { Release-Pictures } catch { Write-Log "Pictures: $($_.Exception.Message)" }
  if ($script:retry -gt 0) { $script:retry-- } elseif ($script:n % 2 -eq 0) { try { Sync-Board; $script:wait = 2 }
    catch { $script:retry = $script:wait; $script:wait = [Math]::Min(6, $script:wait * 2); Write-Log "Could not send; entries are kept and tried again. $($_.Exception.Message)"; Write-Note 'sending' "failed, will try again: $($_.Exception.Message)" } }   # 10, then 20, then every 30 seconds
  if ($script:n % 12 -eq 0) { try { Save-State } catch {} }
  $script:busy = $false })
$eye = New-Object Windows.Forms.Timer; $eye.Interval = 1500   # look at the front window often, so that a short visit counts too
$eye.add_Tick({ if ($script:busy -or $S.paused) { return }; $script:busy = $true; try { Watch-Window } catch { Write-Log "Window: $($_.Exception.Message)" }; $script:busy = $false })
$eye.Start(); $timer.Start(); [Windows.Forms.Application]::Run(); $icon.Dispose(); $mutex.ReleaseMutex()
