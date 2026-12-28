// Windows PowerShell hosts the installed .NET UI Automation runtime. All
// untrusted parameters arrive as UTF-8 JSON on stdin, never as commands.
export const windowsDriver = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
trap { [Console]::Out.WriteLine((@{driverError=$_.Exception.Message} | ConvertTo-Json -Compress)); exit 2 }
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$a = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing,System.Windows.Forms,WindowsBase
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Threading;
public static class AntInput {
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr mode);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int command);
 [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h,int x,int y,int width,int height,bool repaint);
 [DllImport("user32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)] static extern IntPtr SendMessageTimeoutW(IntPtr hwnd, uint message, UIntPtr wparam, string lparam, uint flags, uint timeout, out UIntPtr result);
 [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr hwnd, int index);
 public static void LegacyControl(IntPtr parent, IntPtr child, string value, bool edit) {
   if(child==IntPtr.Zero || GetAncestor(child,2)!=parent) throw new Exception("Control parent changed");
   if(edit && (GetWindowLongW(child,-16)&32)!=0) throw new Exception("Please take over to enter credentials");
   UIntPtr result;
   if(SendMessageTimeoutW(child,edit ? 12u : 245u,UIntPtr.Zero,edit ? value : null,2,2000,out result)==IntPtr.Zero)
     throw new Exception("Window did not confirm control action");
 }
 [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
 [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
 [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
 [StructLayout(LayoutKind.Sequential)] struct POINT { public int x,y; }
 [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public DATA data; }
 [StructLayout(LayoutKind.Explicit)] struct DATA {
   [FieldOffset(0)] public KEY key;
   [FieldOffset(0)] public MOUSE mouse;
 }
 [StructLayout(LayoutKind.Sequential)] struct KEY { public ushort vk,scan; public uint flags,time; public IntPtr extra; }
 [StructLayout(LayoutKind.Sequential)] struct MOUSE { public int x,y,delta; public uint flags,time; public IntPtr extra; }
 static void Send(params INPUT[] items) {
   if(SendInput((uint)items.Length,items,Marshal.SizeOf(typeof(INPUT)))!=items.Length) throw new Exception("Windows blocked input. Check desktop and application privileges.");
 }
 static INPUT Key(ushort vk,ushort scan,uint flags) {
   INPUT i = new INPUT(); i.type=1; i.data.key.vk=vk; i.data.key.scan=scan; i.data.key.flags=flags; return i;
 }
 public static void Type(IntPtr h,string text) {
   foreach(char c in text) {
     if(GetForegroundWindow()!=h) throw new Exception("Focus changed");
     Send(Key(0,c,4),Key(0,c,6));
   }
 }
 public static void Keys(ushort[] keys) {
   var items=new List<INPUT>(); foreach(ushort k in keys) items.Add(Key(k,0,0));
   for(int i=keys.Length-1;i>=0;i--) items.Add(Key(keys[i],0,2));
   Send(items.ToArray());
 }
 static INPUT Mouse(uint flags,int delta) {
   var i=new INPUT(); i.data.mouse.flags=flags; i.data.mouse.delta=delta; return i;
 }
 public static void Pointer(IntPtr h,string action,int x,int y,int x2,int y2,string button,int dy,int dx) {
   var p=new POINT{x=x,y=y};
   if(GetAncestor(WindowFromPoint(p),2)!=h || !SetCursorPos(x,y)) throw new Exception("Target is covered or desktop locked");
   uint down=button=="right"?8u:button=="middle"?32u:2u;
   if(action=="drag") {
     if(GetAncestor(WindowFromPoint(new POINT{x=x2,y=y2}),2)!=h) throw new Exception("Drag target is outside the window");
     Send(Mouse(down,0));
     try { for(int i=1;i<=12;i++) { if(GetForegroundWindow()!=h) throw new Exception("Focus changed"); SetCursorPos(x+(x2-x)*i/12,y+(y2-y)*i/12); Thread.Sleep(8); } }
     finally { Send(Mouse(down*2,0)); }
   } else if(action=="scroll") {
     if(dy!=0) Send(Mouse(2048,-dy));
     if(dx!=0) Send(Mouse(4096,dx));
   } else if(action!="move") {
     Send(Mouse(down,0),Mouse(down*2,0));
     if(action=="double_click" && GetForegroundWindow()==h) Send(Mouse(down,0),Mouse(down*2,0));
   }
 }
}
'@
[void][AntInput]::SetProcessDpiAwarenessContext([IntPtr](-4))
$ui = [Windows.Automation.AutomationElement]
$all = [Windows.Automation.Condition]::TrueCondition
function Write-Result($object) {
  [Console]::Out.WriteLine(($object | ConvertTo-Json -Depth 7 -Compress))
}
if ($a.action -eq 'launch') {
  $p = Start-Process -FilePath $a.app -PassThru
  Write-Result @{pid=$p.Id}
  exit
}
if ($a.action -eq 'windows') {
  $items = foreach ($w in ($ui::RootElement).FindAll([Windows.Automation.TreeScope]::Children,$all)) {
    try {
      $c=$w.Current
      $h=[IntPtr]$c.NativeWindowHandle
      if ($h -and [AntInput]::IsWindowVisible($h) -and $c.Name) {
        $p=Get-Process -Id $c.ProcessId
        @{targetId=("$($p.Id):$($h.ToInt64())"); app=$p.ProcessName; title=$c.Name; foreground=([AntInput]::GetForegroundWindow() -eq $h)}
      }
    } catch {}
  }
  Write-Result @{windows=@($items)}
  exit
}
$parts = $a.targetId.Split(':')
$h=[IntPtr]([long]$parts[1])
$w=$ui::FromHandle($h)
if (!$w -or $w.Current.ProcessId -ne [int]$parts[0] -or ![AntInput]::IsWindowVisible($h)) {throw 'Window no longer available'}
$c=$w.Current
$p=Get-Process -Id $c.ProcessId
if ($p.ProcessName -ne $a.app) {throw 'Window owner changed'}
$b=$c.BoundingRectangle
$rect=@([int]$b.Left,[int]$b.Top,[int]$b.Width,[int]$b.Height)
$info=@{rect=$rect; title=$c.Name; app=$p.ProcessName; foreground=([AntInput]::GetForegroundWindow() -eq $h)}
if ($a.rect -and ($rect -join ',') -ne ($a.rect -join ',')) {throw 'Window moved. Observe it again.'}
if ($a.title -and $a.title -ne $c.Name) {throw 'Window changed. Observe it again.'}
if ($a.action -eq 'focus') {
  if ($c.IsOffscreen) {[void][AntInput]::ShowWindow($h,9)}
  [void][AntInput]::SetForegroundWindow($h)
  Start-Sleep -Milliseconds 80
  if ([AntInput]::GetForegroundWindow() -ne $h) {throw 'Please bring the selected window to the foreground'}
  $info.foreground=$true
} elseif ($a.action -eq 'resize') {
  if (![AntInput]::MoveWindow($h,$a.x,$a.y,$a.width,$a.height,$true)) {throw 'MoveWindow failed'}
} elseif ($a.action -in 'observe','invoke','fill') {
  $tree = New-Object Collections.ArrayList
  $found=$false
  foreach ($el in $w.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Automation]::ControlViewCondition)) {
    if ($tree.Count -ge 180) {break}
    $v=$el.Current
    if ($v.IsOffscreen) {continue}
    $ref=$el.GetRuntimeId() -join '.'
    $legacyEdit=$v.ClassName -match '^(WindowsForms[0-9]+\.)?EDIT(\.|$)'
    $legacyButton=$v.ClassName -match '^(WindowsForms[0-9]+\.)?BUTTON(\.|$)'
    if ($a.action -eq 'observe') {
      $r=$v.BoundingRectangle
      $row=@{elementId=$ref; name=$v.Name; role=$v.ControlType.ProgrammaticName; enabled=$v.IsEnabled}
      if ($legacyEdit) {$row.role='ControlType.Edit'}
      if ($legacyButton) {$row.role='ControlType.Button'}
      if ($v.IsPassword) {$row.name='password'}
      if (!$r.IsEmpty) {$row.xy=@([int]($r.X-$b.X),[int]($r.Y-$b.Y))}
      [void]$tree.Add($row)
    } elseif ($ref -eq $a.elementId) {
      if ($v.IsPassword) {throw 'Please take over to enter credentials'}
      $pattern=$null
      if ($a.action -eq 'fill') {
        if ($el.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)) {
          $pattern.SetValue([string]$a.text)
        } elseif ($legacyEdit) {
          [AntInput]::LegacyControl($h,[IntPtr]$v.NativeWindowHandle,[string]$a.text,$true)
        } else {throw 'Edit pattern unavailable'}
      } else {
        if ($el.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$pattern)) {
          $pattern.Invoke()
        } elseif ($legacyButton) {
          [AntInput]::LegacyControl($h,[IntPtr]$v.NativeWindowHandle,'',$false)
        } else {throw 'Invoke pattern unavailable'}
      }
      $found=$true
      break
    }
  }
  if ($a.action -eq 'observe') {$info.tree=@($tree)}
  elseif (!$found) {throw 'Control unavailable. Observe again.'}
} else {
  if (!$info.foreground) {throw 'Focus the selected window and observe it again'}
  if ($a.action -eq 'screenshot') {
    $area=[Drawing.Rectangle]::Intersect([Windows.Forms.SystemInformation]::VirtualScreen,[Drawing.Rectangle]::new($rect[0],$rect[1],$rect[2],$rect[3]))
    if ($a.region) {
      $crop=[Drawing.Rectangle]::new(($rect[0]+$a.region.x),($rect[1]+$a.region.y),$a.region.width,$a.region.height)
      $area=[Drawing.Rectangle]::Intersect($area,$crop)
    }
    $bitmap=[Drawing.Bitmap]::new($area.Width,$area.Height)
    $graphics=[Drawing.Graphics]::FromImage($bitmap)
    $stream=[IO.MemoryStream]::new()
    try {
      $graphics.CopyFromScreen($area.Location,[Drawing.Point]::Empty,$area.Size)
      $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
      $info.pixels=[Convert]::ToBase64String($stream.ToArray())
      $info.origin=@(($area.X-$rect[0]),($area.Y-$rect[1]))
      $info.size=@($area.Width,$area.Height)
    } finally { $graphics.Dispose(); $bitmap.Dispose(); $stream.Dispose() }
  } elseif ($a.action -eq 'type') {
    if (($ui::FocusedElement).Current.IsPassword) {throw 'Please take over to enter credentials'}
    [AntInput]::Type($h,$a.text)
  } elseif ($a.action -eq 'key') {
    $keys=foreach ($k in $a.key.Split('+')) {
      $name = switch ($k) { 'Control' {'ControlKey'} 'Shift' {'ShiftKey'} 'Alt' {'Menu'} 'Backspace' {'Back'} default {$k} }
      [uint16][Windows.Forms.Keys]$name
    }
    [AntInput]::Keys([uint16[]]$keys)
  } else {
    [AntInput]::Pointer($h,$a.action,($rect[0]+$a.x),($rect[1]+$a.y),($rect[0]+$a.x2),($rect[1]+$a.y2),$a.button,$a.dy,$a.dx)
  }
}
Write-Result $info
`;
