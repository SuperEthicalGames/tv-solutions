// En un televisor basta escribir la dirección principal: pasa solo a la pantalla.
if (/Web0S|Tizen|SMART-?TV|VIDAA|GoogleTV|Google TV|Android TV|BRAVIA|AFT[A-Z]|CrKey|HbbTV/i.test(navigator.userAgent)) location.replace('tv.html');
