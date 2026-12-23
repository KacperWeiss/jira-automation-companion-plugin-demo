# Jira Automation Companion - DEMO

[English version](README.md)

> **To jest demo.** Pokazuje małą część Jira Automation Companion. Pełna wersja to osobny, prywatny
> projekt, który już działa; w przygotowaniu jest tylko to demo.

**[Zobacz demo online](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/pl.html)**, bez
instalowania: klikalna makieta i kompletna przykładowa specyfikacja.

**[Zobacz pełną wersję w działaniu](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/pl.html#films)**: trzy krótkie filmy, dla managera, dla programisty i
o ustawieniach (głos po angielsku, polskie napisy).

[![Kadr z filmu: kolejność prac w oknie aplikacji](docs/films/manager.jpg)](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/pl.html#films)

Opisz aplikację zwykłymi słowami, a dostaniesz makietę, którą można przeklikać: ekrany na komputer i
telefon, także z sytuacjami, o których zwykle się zapomina, np. „brak wolnych terminów”.

Demo można wypróbować na dwa sposoby. Żaden nie wymaga konta w Jirze. Demo było testowane w systemie Windows.

| | Czego potrzebujesz | Kto płaci za Claude |
| --- | --- | --- |
| [W Claude Code](#wypróbuj-w-claude-code) | Node.js i Claude Code | Twój plan Claude Code |
| [Bez Claude Code](#wypróbuj-bez-claude-code-eksperymentalne) (eksperymentalne) | Windows i Node.js; klucz API tylko do nowych makiet | Twoje konto Claude Console |

## Wypróbuj w Claude Code

Potrzebujesz [Claude Code](https://code.claude.com) i [Node.js](https://nodejs.org) w wersji 18 lub nowszej.

**1. Zainstaluj demo** na jeden z dwóch sposobów:

**Opcja A - najpierw pobierz.** Pobierz to repozytorium, otwórz terminal w jego folderze i uruchom:

```
claude plugin marketplace add ./
claude plugin install jira-companion-demo@jira-automation-companion-demo
```

**Opcja B - prosto z GitHuba.** Niczego nie pobierasz samodzielnie, ale potrzebujesz programu
[Git](https://git-scm.com). W dowolnym terminalu uruchom:

```
claude plugin marketplace add KacperWeiss/jira-automation-companion-plugin-demo
claude plugin install jira-companion-demo@jira-automation-companion-demo
```

**2. Uruchom `claude`** i wpisz jedno z poleceń:

| Wpisz | Co się stanie |
| --- | --- |
| `/jira-companion-demo:app` | otworzy się okno, w którym wszystko robisz przyciskami |
| `/jira-companion-demo:mockup example` | otworzy się gotowy przykład: umawianie wizyty u fryzjera |
| `/jira-companion-demo:mockup aplikacja do rezerwacji w serwisie rowerowym` | powstanie makieta z Twojego opisu |

Nie zamykaj terminala, gdy korzystasz z okna: Claude pracuje w terminalu, a okno pokazuje wynik.

## Wypróbuj bez Claude Code (eksperymentalne)

1. Zainstaluj [Node.js](https://nodejs.org) w wersji 18 lub nowszej.
2. Pobierz to repozytorium (**Code > Download ZIP**) i rozpakuj je.
3. W rozpakowanym folderze kliknij dwukrotnie **Start demo - Windows**. Jeśli Windows ostrzeże o
   nieznanym pliku, wybierz **Więcej informacji > Uruchom mimo to**.

Gotowy przykład otwiera się bez klucza.

**Tworzenie własnej makiety z kluczem API jest eksperymentalne:** zostało sprawdzone tylko na
symulowanych odpowiedziach Claude, jeszcze nie z prawdziwym kluczem. Żeby spróbować, wklej w oknie
[klucz Claude API](https://platform.claude.com/settings/keys). Okno pokazuje przybliżony koszt każdej
prośby. Klucz zostaje w pamięci programu do zamknięcia okna: nigdy nie jest zapisywany i trafia tylko do
Anthropic. Możesz go też ustawić w zmiennej środowiskowej `JCA_DEMO_API_KEY` przed uruchomieniem demo.

## Zacznij od zadania w Jirze (opcjonalnie)

Demo może przeczytać jedno zadanie z Jiry i zaproponować potrzebne ekrany. **Tylko czyta**: nie może
niczego zmienić w Jirze. Działa z Jira Cloud i z Jirą na serwerze firmy (Data Center).

1. Utwórz token. Jira Cloud:
   [tokeny API](https://id.atlassian.com/manage-profile/security/api-tokens) > **Create API token** (nie
   ten „with scopes”). Serwer firmy: Twój profil > **Personal Access Tokens**.
2. Kliknij dwukrotnie **Jira token - Windows** w folderze demo (po instalacji prosto z GitHuba pobierz w
   tym celu repozytorium) i wklej token. Zostanie zapisany w Twojej zmiennej środowiskowej `JIRA_PAT`;
   tym samym plikiem możesz go usunąć.
3. Uruchom ponownie demo albo Claude Code razem z terminalem. W oknie wybierz **Połącz z Jirą** i wpisz
   adres.

Potem wpisz klucz zadania w oknie albo `/jira-companion-demo:mockup ABC-123` w Claude Code. Treść tego
zadania trafia do Claude, tak jak wszystko, o co go prosisz. Token nie.

## Gdzie są Twoje makiety

Oba sposoby zapisują je w folderze `jira-companion-demo` w Twoim folderze domowym, więc makieta zrobiona
jednym sposobem otwiera się też w drugim.

## Co już robi pełna wersja

- pisze specyfikację w Confluence na podstawie rozmowy, z makietami takimi jak tutaj
- dzieli specyfikację na zadania w Jirze z estymatami i planuje ich kolejność: co blokuje co i co można
  robić równolegle
- przygotowuje raporty ze sprintu, podsumowania na daily i przeglądy backlogu
- prowadzi programistę od zadania w Jirze do sprawdzonego kodu
- najpierw pokazuje zmiany w Jirze i Confluence i czeka na Twoje „tak”, chyba że prosisz dokładnie o daną
  zmianę

**Zobacz przykład:**
[specyfikacja przygotowana przez pełną wersję](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/example-spec/pl.html),
z makietami, kolejnością prac i rozmową, z której powstała.

**Zobacz w działaniu:** [trzy krótkie filmy](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/pl.html#films).

## Przygotowanie tego demo

Ta lista dotyczy tylko demo, nie pełnej wersji.

- [x] Klikalne makiety w Claude Code
- [x] Okno aplikacji, żeby nie wpisywać poleceń
- [x] Aplikacja bez Claude Code, z własnym kluczem API (eksperymentalna)
- [x] Makieta z zadania w Jirze
- [x] Przykładowa specyfikacja, taka jaką pełna wersja zapisuje w Confluence
- [x] Przykład do obejrzenia online
- [x] Filmy z pełną wersją w działaniu

## Licencja

Demo można wypróbować bezpłatnie, ale nie jest to open source. Zobacz [LICENSE](LICENSE).

Projekt nie jest powiązany z firmami Atlassian ani Anthropic. Jira i Confluence to znaki towarowe firmy
Atlassian.
