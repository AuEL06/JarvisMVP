Option Explicit

Dim fileSystem, repositoryRoot, electronExe, shell
Set fileSystem = CreateObject("Scripting.FileSystemObject")
repositoryRoot = fileSystem.GetParentFolderName(WScript.ScriptFullName)
electronExe = fileSystem.BuildPath(repositoryRoot, "node_modules\electron\dist\electron.exe")

If Not fileSystem.FileExists(electronExe) Then
  MsgBox "Electron is not installed. Run npm ci in the repository first.", vbCritical, "JarvisMVP"
  WScript.Quit 1
End If

Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = repositoryRoot
shell.Run Chr(34) & electronExe & Chr(34) & " " & Chr(34) & repositoryRoot & Chr(34), 0, False
