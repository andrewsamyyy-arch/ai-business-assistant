' Starts the Business Assistant screen with no console window.
' If the server is already running, this only opens the screen.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
node = sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
If Not fso.FileExists(node) Then node = "node"
sh.CurrentDirectory = folder
sh.Run """" & node & """ """ & folder & "\server.mjs"" --open", 0, False
