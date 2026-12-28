"""Nome do aparelho para a própria pessoa reconhecer, a partir do navegador."""

# A ordem importa: o Edge também se diz Chrome, e o Chrome também se diz Safari.
BROWSERS = (
    ("Edg", "Edge"),
    ("OPR/", "Opera"),
    ("SamsungBrowser", "Samsung Internet"),
    ("Firefox", "Firefox"),
    ("FxiOS", "Firefox"),
    ("CriOS", "Chrome"),
    ("Chrome", "Chrome"),
    ("Safari", "Safari"),
)
SYSTEMS = (
    ("iPhone", "iPhone"),
    ("iPad", "iPad"),
    ("Android", "Android"),
    ("Windows", "Windows"),
    ("CrOS", "Chromebook"),
    ("Macintosh", "Mac"),
    ("Linux", "Linux"),
)


def device_name(user_agent: str) -> str:
    """O texto do navegador é escolhido por quem acessa: só saem nomes desta lista."""

    def find(options, fallback):
        return next((name for mark, name in options if mark in user_agent), fallback)

    browser = find(BROWSERS, "Navegador desconhecido")
    system = find(SYSTEMS, "")
    return f"{browser} em {system}" if system else browser
