# Firma el paquete Android (pide las dos contraseñas de la llave). Ver SUBIR-VERSION.md
Set-Location $PSScriptRoot
$env:NoDefaultCurrentDirectoryInExePath = ''
$env:JAVA_TOOL_OPTIONS = '-Djava.net.preferIPv4Stack=true'
& 'C:\Users\hp\.bubblewrap\cli\node_modules\.bin\bubblewrap.cmd' build
