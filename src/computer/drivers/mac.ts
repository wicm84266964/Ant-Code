// Run with the local Swift toolchain, or compile this source once and point
// ANT_CODE_MAC_HELPER at the signed helper with the required TCC grants.
export const macDriver = String.raw`
import Cocoa
import ApplicationServices
import CoreGraphics
import ScreenCaptureKit

typealias Dict = [String:Any]
func fail(_ why: String) -> Never { FileHandle.standardError.write(Data(why.utf8)); exit(1) }
func output(_ value: Dict) -> Never {
    guard let data = try? JSONSerialization.data(withJSONObject: value) else {fail("Invalid driver response")}
    FileHandle.standardOutput.write(data)
    exit(0)
}
let a = try JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile()) as! Dict
func text(_ key: String) -> String { a[key] as? String ?? "" }
func num(_ key: String) -> CGFloat { CGFloat((a[key] as? NSNumber)?.doubleValue ?? 0) }
func attr(_ el: AXUIElement,_ key:String) -> CFTypeRef? {
    var value: CFTypeRef?
    AXUIElementCopyAttributeValue(el,key as CFString,&value)
    return value
}
func set(_ el: AXUIElement,_ key:String,_ value: CFTypeRef) {
    if AXUIElementSetAttributeValue(el,key as CFString,value) != .success {fail("Accessibility action unavailable")}
}
let action = text("action")
if action == "launch" {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/usr/bin/open")
    task.arguments = ["-a",text("app")]
    try task.run()
    task.waitUntilExit()
    if task.terminationStatus != 0 {fail("Application launch failed")}
    output(["launched":true])
}
guard AXIsProcessTrusted() else {fail("请在系统设置的隐私与安全性中允许辅助功能访问。")}
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [Dict] ?? []
let front = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0
var windows = [Dict]()
for row in list where row["kCGWindowLayer"] as? Int == 0 {
    guard let pid = row["kCGWindowOwnerPID"] as? Int, let id = row["kCGWindowNumber"] as? Int else { continue }
    windows.append(["targetId":"\(pid):\(id)", "title":row["kCGWindowName"] as? String ?? "",
        "app":row["kCGWindowOwnerName"] as? String ?? "", "foreground": Int(front)==pid])
}
if action == "windows" {output(["windows":windows])}
let ids = text("targetId").split(separator:":").compactMap {UInt32($0)}
guard ids.count == 2, let row = list.first(where: { $0["kCGWindowNumber"] as? UInt32 == ids[1] && $0["kCGWindowOwnerPID"] as? UInt32 == ids[0] }),
    let raw = row["kCGWindowBounds"] as? Dict, let bounds = CGRect(dictionaryRepresentation: raw as CFDictionary),
    row["kCGWindowOwnerName"] as? String == text("app") else {fail("Window changed. Observe again.")}
let pid = pid_t(ids[0])
let app = AXUIElementCreateApplication(pid)
let title = row["kCGWindowName"] as? String ?? ""
let rect = [Int(bounds.minX),Int(bounds.minY),Int(bounds.width),Int(bounds.height)]
if let old = a["rect"] as? [Int], old != rect || title != text("title") {fail("Window moved or changed")}
let candidates = (attr(app,"AXWindows") as? [AXUIElement] ?? []).filter { window in
    guard let p = attr(window,"AXPosition"), let s = attr(window,"AXSize") else { return false }
    var pt = CGPoint.zero, size = CGSize.zero
    AXValueGetValue(p as! AXValue, .cgPoint, &pt)
    AXValueGetValue(s as! AXValue, .cgSize, &size)
    return abs(pt.x-bounds.minX)<2 && abs(pt.y-bounds.minY)<2 && abs(size.width-bounds.width)<2 && (title.isEmpty || attr(window,"AXTitle") as? String == title)
}
guard candidates.count == 1, let window = candidates.first else {fail("Select one visible window with a unique position")}
var info:Dict = ["rect":rect,"title":title,"app":text("app"),"foreground":front == pid]
if action == "focus" {
    NSRunningApplication(processIdentifier:pid)?.activate(options:[.activateIgnoringOtherApps])
    if AXUIElementPerformAction(window,"AXRaise" as CFString) != .success {fail("Cannot raise window")}
    output(info)
}
if action == "resize" {
    var position = CGPoint(x:num("x"),y:num("y")), size = CGSize(width:num("width"),height:num("height"))
    set(window,"AXPosition",AXValueCreate(.cgPoint,&position)!)
    set(window,"AXSize",AXValueCreate(.cgSize,&size)!)
    output(info)
}
if ["observe","fill","invoke"].contains(action) {
    var tree = [Dict]()
    func walk(_ el:AXUIElement,_ id:String,_ depth:Int) {
        if depth > 14 || tree.count >= 180 {return}
        let role = attr(el,"AXRole") as? String ?? ""
        let name = attr(el,"AXTitle") as? String ?? attr(el,"AXDescription") as? String ?? ""
        let secure = attr(el,"AXSubrole") as? String == "AXSecureTextField"
        let ref = id + ":" + String(Data((role+name).utf8).base64EncodedString().prefix(48))
        tree.append(["elementId":String(ref),"role":role,"name":secure ? "password" : String(name.prefix(160))])
        if action != "observe" && ref == text("elementId") {
            if secure {fail("请接管并登录")}
            if action == "fill" { set(el,"AXValue",text("text") as CFString) }
            else if AXUIElementPerformAction(el,"AXPress" as CFString) != .success {fail("Cannot press control")}
            output(info)
        }
        for (index,child) in (attr(el,"AXChildren") as? [AXUIElement] ?? []).enumerated() { walk(child,id+"."+String(index),depth+1) }
    }
    walk(window,"0",0)
    if action != "observe" {fail("Control changed")}
    info["tree"] = tree
    output(info)
}
guard front == pid, let focus = attr(app,"AXFocusedWindow"), CFEqual(focus,window) else {fail("Focus target first")}
if action == "screenshot" {
    guard CGPreflightScreenCaptureAccess() else {fail("请在系统设置中允许屏幕录制。")}
    guard #available(macOS 14.0, *) else {fail("Screen capture requires macOS 14 or later")}
    let done = DispatchSemaphore(value:0)
    var image:CGImage?
    SCShareableContent.getExcludingDesktopWindows(true,onScreenWindowsOnly:true) { content, error in
        guard let target = content?.windows.first(where: {$0.windowID == ids[1]}) else { done.signal(); return }
        let filter = SCContentFilter(desktopIndependentWindow:target)
        let configuration = SCStreamConfiguration()
        configuration.width = Int(bounds.width)
        configuration.height = Int(bounds.height)
        configuration.showsCursor = false
        configuration.ignoreShadowsSingleWindow = true
        SCScreenshotManager.captureImage(contentFilter:filter,configuration:configuration) { picture, error in
            image = picture
            done.signal()
        }
    }
    guard done.wait(timeout:.now()+6) == .success, let picture=image else {fail("Screen capture unavailable")}
    let img = NSImage(cgImage:picture,size:bounds.size)
    var area = CGRect(origin:.zero,size:bounds.size)
    if let crop = a["region"] as? Dict, let x = crop["x"] as? Int, let y = crop["y"] as? Int, let w = crop["width"] as? Int, let h = crop["height"] as? Int {
        area = area.intersection(CGRect(x:x,y:y,width:w,height:h))
    }
    guard !area.isEmpty, let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:Int(area.width),pixelsHigh:Int(area.height),bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0) else {fail("Invalid screenshot area")}
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:bitmap)
    img.draw(in:CGRect(x:-area.minX,y:area.maxY-bounds.height,width:bounds.width,height:bounds.height))
    NSGraphicsContext.restoreGraphicsState()
    info["origin"] = [Int(area.minX),Int(area.minY)]
    info["size"] = [Int(area.width),Int(area.height)]
    info["pixels"] = bitmap.representation(using:.png,properties:[:])!.base64EncodedString()
} else if action == "type" || action == "key" {
    if let el = attr(app,"AXFocusedUIElement"), attr(el as! AXUIElement,"AXSubrole") as? String == "AXSecureTextField" {fail("请接管并登录")}
    var flags = CGEventFlags()
    var key:CGKeyCode = 0
    if action == "key" {
        let codes:[String:CGKeyCode] = ["a":0,"s":1,"d":2,"f":3,"h":4,"g":5,"z":6,"x":7,"c":8,"v":9,"b":11,"q":12,"w":13,"e":14,"r":15,"y":16,"t":17,"o":31,"u":32,"i":34,"p":35,"l":37,"j":38,"k":40,"n":45,"m":46,"enter":36,"return":36,"tab":48,"space":49,"backspace":51,"escape":53,"left":123,"right":124,"down":125,"up":126,"delete":117]
        var parts=text("key").lowercased().split(separator:"+").map(String.init)
        guard let last = parts.popLast(), let code = codes[last] else {fail("Unsupported key")}
        key = code
        for part in parts {
            switch part {
            case "command","cmd","meta": flags.insert(.maskCommand)
            case "control","ctrl": flags.insert(.maskControl)
            case "alt","option": flags.insert(.maskAlternate)
            case "shift": flags.insert(.maskShift)
            default: fail("Unsupported modifier")
            }
        }
    }
    for ch in (action == "type" ? text("text").map(String.init) : [""]) {
        for down in [true,false] {
            let e = CGEvent(keyboardEventSource:nil,virtualKey:key,keyDown:down)!
            e.flags=flags
            let chars=Array(ch.utf16)
            if !chars.isEmpty { e.keyboardSetUnicodeString(stringLength:chars.count,unicodeString:chars) }
            e.postToPid(pid)
        }
    }
} else {
    let point=CGPoint(x:bounds.minX+num("x"),y:bounds.minY+num("y"))
    let right=text("button")=="right"
    func send(_ type:CGEventType,_ pt:CGPoint,_ count:Int64 = 1) {
        let event=CGEvent(mouseEventSource:nil,mouseType:type,mouseCursorPosition:pt,mouseButton:right ? .right : .left)!
        event.setIntegerValueField(.mouseEventClickState,value:count)
        event.postToPid(pid)
    }
    if action=="scroll" {
        send(.mouseMoved,point)
        CGEvent(scrollWheelEvent2Source:nil,units:.pixel,wheelCount:2,wheel1:-Int32(num("dy")),wheel2:Int32(num("dx")),wheel3:0)?.postToPid(pid)
    } else if action=="move" {send(.mouseMoved,point)}
    else if action=="drag" {
        let to=CGPoint(x:bounds.minX+num("x2"),y:bounds.minY+num("y2"))
        send(.leftMouseDown,point); send(.leftMouseDragged,to); send(.leftMouseUp,to)
    } else {
        for i in 1...(action=="double_click" ? 2 : 1) {
            send(right ? .rightMouseDown : .leftMouseDown,point,Int64(i))
            send(right ? .rightMouseUp : .leftMouseUp,point,Int64(i))
        }
    }
}
output(info)
`;
