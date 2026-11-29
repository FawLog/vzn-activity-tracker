# Event Editor UX v2

Status: approved; implementation started. Baseline: main `120ade608178af7673b0c0b0721f3bfd8ce4ef7f` (PR #106).

## Цель
Система проверяет всё, что может проверить самостоятельно. Офицер подтверждает достоверность исходных данных, исторический состав и фактическую полноту результатов. Сохранить первичные записи, безопасность, CSRF, ревизии, правило 48 часов, аналитические формулы и различие между unknown, zero, absent, not registered, no-show, excused/no duty. Не вводить новые типы событий.

## Единая модель
1. Внесение данных: OCR, вставка, ручные правки. Черновик не публикуется автоматически.
2. Проверка и публикация: единый экран, автоматические проверки, предварительный расчёт, выбор частичной или полной публикации. Частичная по умолчанию: только достоверная информация; отсутствующие данные неизвестны. Полная — явное подтверждение исторической применимости и полноты, сервер проверяет обязательные условия.
3. Флаги roster_complete, registration_complete, attendance_complete, results_complete — внутреннее состояние, не последовательность галочек.
4. Save draft сохраняет прогресс; Save reviewed draft, дублирующие подтверждения и legacy manual attendance убираются из обычного сценария. Подтверждение удаления, перезаписи конфликтующих результатов и неоднозначных OCR совпадений сохраняется.

## Championship
- Один список регистраций, фильтр и ручные исключения. Отображать зарегистрированных, неизвестных, исключения и размер именно проверенного состава, не просто число записей.
- Partial: положительные регистрации и явные исключения, пропущенные unknown.
- Complete: независимое число зарегистрированных в игре; проверяемый исторический состав предложен автоматически, редактируем; известная принадлежность к академии запрещает включение; полный состав ограничен tracked primary, неподтверждённые технические записи сохраняются только как исходные данные. Система считает состав, показывает кандидатов на not registered. Не требовать ручного дублирования размера состава.
- Объединить Complete registration list, Confirm full registration list, Confirm and mark unregistered, Save reviewed draft, повторную галочку публикации в одно осознанное действие.
- Проверка числа, сохранение актуальных строк и публикация атомарны. Конфликт ревизии или валидации оставляет прежний черновик.

## Mobilization
- Результаты (выполненные задания, очки), отсутствующее значение не равно нулю.
- Один выбор полноты при публикации. Для полной выборки проверяемый состав и явно записанные очки каждого eligible игрока; неполные данные публикуются partial. Никакой автоматической генерации нулей.
- Не менять формулу вклада и Overall.

## OCR (все редакторы)
- Upload screenshots → Recognize → Review & import. Выбор файлов не запускает платный/внешний Vision API сам по себе.
- Автоматически открыть предварительные результаты после OCR; сначала конфликты, unresolved и suggested. Точные совпадения сворачиваются, но доступны для просмотра. Сохранить исходные скриншоты в preview до успешного импорта; не публиковать автоматически.
- Неоднозначные идентификаторы требуют проверки, дубликаты объединяются, разные результаты для FID не перезаписываются молча. Объединить подтверждение suggested и Canyon summary с общей осознанной проверкой импорта без снижения требований.
- Сохранить проверки числовых значений, легии, ролей и существующих перезаписей; не пропускать частично прочитанные строки и предупреждения.

## Bear Trap
- Единая область цикла: ожидаемые ловушки и хосты, состояние данных, единый итоговый обзор. Хост выбирается только для ловушки.
- Ожидаемые сессии из календаря (явно запланированные; прогноз не доказательство). Ручная корректировка для исторических/незапланированных циклов с подтверждением. Не скрывать незаполненные/не связанные ожидаемые ловушки.
- Известные исторические дома определяются автоматически; спорные строки отдельно, групповое подтверждение выбранных игроков с явной аттестацией. Не считать сегодняшний состав историческим.
- Предпросмотр unique present, would be absent, excused, no duty, unknown, academy excluded. Урон суммируется, посещение раз за цикл; partial не создаёт отсутствующих, complete требует всех ожидаемых ловушек и проверенного состава.
- Исходные данные академии сохранить; не включать её собственных игроков в учёт VZN. Убрать legacy manual attendance из стандартного UI.

## Foundry / Canyon
- Единая рабочая область с двумя легиями, у каждой Registration и Battle results (4 блока). Показать game counts, main/substitute, scores и конкретные blockers. Переход к проблемному блоку без лишних подтверждений.
- Общий финальный обзор, уникальные зарегистрированные/участники, отдельно legion no-shows и not registered, проверенный состав и исключения. Confirm & publish один раз; partial остаётся доступным с ясным предупреждением.
- Использовать существующую атомарную серверную проверку обеих легий, регистрации, персональных рейтингов и состава. Не допускать полную публикацию с неразрешёнными конфликтами, неверными counts или незаполненным рейтингом; явно пустой рейтинг требует осознанного подтверждения.

## Черновики и календарь
- Автосохранение корректных правок с debounce, индикаторы Saving/Saved/Error; без автоматической публикации, без генерации новых строк или потери данных. Serialize updates, контроль revision, при conflict остановить autosave, показать reload/retry, не затирать чужие правки. Не уходить при незавершённой записи; OCR preview отдельный от сохранённых результатов.
- Общий редактор из Event History и Calendar. Убрать лишние подтверждения owner/date/session, если уже известны; явно подтверждать estimated UTC start или нестандартную привязку. Сохранить read-only Member и доступ к published results.

## План PR (номера предварительные)
- #107 — общий контракт публикации для single-session, Championship и Mobilization. Backend атомарная операция, проверка revision, безопасные partial/complete, frontend, регрессии.
- #108 — OCR: автоматический preview, review by exception, единый import.
- #109 — Bear cycle и исторические исключения.
- #110 — Foundry/Canyon: четыре блока и единый publish.
- #111 — autosave, Calendar, общая функциональная/визуальная приёмка.

## Acceptance / QA
Проверить happy path и ошибки для каждого типа; partial vs complete, исторический состав и academy exclusion, zero vs missing, конфликт ревизий, двойной submit, повторное открытие, OCR match/conflict, обе легии, неполный Bear, запрет Member mutations, отсутствие повторных подтверждений. Desktop 1440×900, 1280×800, mobile 390×844, доступность и читаемость. Каждый PR — небольшая совместимая поставка; 6 обязательных CI jobs на точном SHA, squash-only, no CI/security/workflow changes, production проверяется отдельно. Не выполнять тяжёлые задачи на VPS, не удалять историю, не менять схему без необходимости. Не считать реализацию принятой до CI и визуальной/production проверки.

### Stage 5 implementation
- Autosave debounce: 1.2 seconds after valid manual edits, serialized with other editor mutations. Explicit Save draft and publication remain separate. Only edited/explicitly added or previously stored rows are saved automatically; zero is retained, no placeholder roster rows are materialized by autosave. Invalid values or unfinished pasted input pause autosave. Session switches flush valid pending edits; in-flight requests lock mutations.
- Failed saves keep local edits. Retry recoverable errors; stale revision, deleted or closed session requires explicit reload with a discard warning. No unconditional overwrite or server-side revision bypass. OCR preview stays local and independently guarded.
- Calendar uses the shared editor. Explicit session identity is still required for advanced historical linking; no duplicate identity checkbox for a known single-session calendar draft.
- Added unit and browser regression coverage for autosave, explicit zero, untouched suggested rows, network failure/retry, real stale revision, reload, calendar persistence and cross-legion switching. Existing all-event and viewport suites remain required. Production visual and deployment verification are separate acceptance steps.
