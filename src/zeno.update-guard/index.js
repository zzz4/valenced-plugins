(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

  const SELF_ID = 'zeno.update-guard'
  const COMMUNITY_REPO = 'https://community.valenced.app/index.json'

  const STRINGS = {
    en: {
      updateTitle: 'Valenced update',
      updateBody: '{count} unofficial plugin(s) may crash.',
      keepBtn: 'Keep enabled',
      disableBtn: 'Disable & reload',
      noticeTitle: '{count} plugin(s) disabled',
      noticeBody: 'Valenced was updated. Wait for their updates before restoring them.',
      restoreAction: 'Restore',
      okBtn: 'OK',
      confirmTitle: 'Restore plugins?',
      confirmBody: 'If even one plugin isn\'t updated, Valenced may crash.',
      confirmBtn: 'Restore & reload',
      cancelBtn: 'Cancel',
      statusCurrent: 'Current Valenced: {version}',
      disabledList: 'Disabled plugins ({count})',
      restoreBtn: 'Restore disabled plugins ({count})',
      noBackup: 'No backed-up plugins to restore.',
      newLabel: 'When a disabled plugin gets a new version',
      modeOff: 'Do nothing',
      modeNotify: 'Notify me',
      modeAuto: 'Install and restore',
      modeAutoSub: 'A new version may still crash',
      newTitle: 'New version for {count} plugin(s)',
      doneTitle: '{count} plugin(s) updated and restored',
      reloadBtn: 'Reload',
      checkBtn: 'Check for new versions',
      noneNew: 'No new version yet.',
      checkFailed: 'Could not check for new versions.',
      keepLabel: 'Never disable',
      keepSub: 'They stay enabled after a Valenced update and may crash.',
      keepRepo: 'Whole repository',
      noRepo: 'Installed from a ZIP',
      neededBy: 'Needed by {name}',
      byAuthor: 'by {name}',
    },
    fr: {
      updateTitle: 'Mise à jour de Valenced',
      updateBody: '{count} plugin(s) non officiel(s) risquent de planter.',
      keepBtn: 'Les garder',
      disableBtn: 'Désactiver et recharger',
      noticeTitle: '{count} plugin(s) désactivé(s)',
      noticeBody: 'Valenced a été mis à jour. Attends leurs mises à jour avant de les restaurer.',
      restoreAction: 'Restaurer',
      okBtn: 'OK',
      confirmTitle: 'Restaurer les plugins ?',
      confirmBody: 'Si un seul plugin n\'est pas à jour, Valenced peut planter.',
      confirmBtn: 'Restaurer et recharger',
      cancelBtn: 'Annuler',
      statusCurrent: 'Valenced actuel : {version}',
      disabledList: 'Plugins désactivés ({count})',
      restoreBtn: 'Restaurer les plugins désactivés ({count})',
      noBackup: 'Aucun plugin sauvegardé à restaurer.',
      newLabel: 'Quand un plugin désactivé a une nouvelle version',
      modeOff: 'Ne rien faire',
      modeNotify: 'Me prévenir',
      modeAuto: 'Installer et restaurer',
      modeAutoSub: 'Une nouvelle version peut quand même planter',
      newTitle: 'Nouvelle version pour {count} plugin(s)',
      doneTitle: '{count} plugin(s) mis à jour et restauré(s)',
      reloadBtn: 'Recharger',
      checkBtn: 'Chercher de nouvelles versions',
      noneNew: 'Pas encore de nouvelle version.',
      checkFailed: 'Impossible de chercher de nouvelles versions.',
      keepLabel: 'Ne jamais désactiver',
      keepSub: 'Ils restent activés après une mise à jour de Valenced et peuvent planter.',
      keepRepo: 'Tout le dépôt',
      noRepo: 'Installés par ZIP',
      neededBy: 'Requis par {name}',
      byAuthor: 'par {name}',
    },
    bg: {
      updateTitle: 'Обновление на Valenced',
      updateBody: '{count} неофициални добавки може да се сринат.',
      keepBtn: 'Остави ги включени',
      disableBtn: 'Изключи и презареди',
      noticeTitle: 'Изключени добавки: {count}',
      noticeBody: 'Valenced беше обновен. Изчакай техните обновления, преди да ги възстановиш.',
      restoreAction: 'Възстанови',
      okBtn: 'ОК',
      confirmTitle: 'Да възстановя ли добавките?',
      confirmBody: 'Ако дори една добавка не е обновена, Valenced може да се срине.',
      confirmBtn: 'Възстанови и презареди',
      cancelBtn: 'Отказ',
      statusCurrent: 'Текущ Valenced: {version}',
      disabledList: 'Изключени добавки ({count})',
      restoreBtn: 'Възстанови изключените добавки ({count})',
      noBackup: 'Няма запазени добавки за възстановяване.',
      newLabel: 'Когато изключена добавка получи нова версия',
      modeOff: 'Не прави нищо',
      modeNotify: 'Извести ме',
      modeAuto: 'Инсталирай и възстанови',
      modeAutoSub: 'Новата версия пак може да се срине',
      newTitle: 'Нова версия за добавки: {count}',
      doneTitle: 'Обновени и възстановени добавки: {count}',
      reloadBtn: 'Презареди',
      checkBtn: 'Провери за нови версии',
      noneNew: 'Все още няма нова версия.',
      checkFailed: 'Проверката за нови версии е неуспешна.',
      keepLabel: 'Никога не изключвай',
      keepSub: 'Остават включени след обновяване на Valenced и може да се сринат.',
      keepRepo: 'Цялото хранилище',
      noRepo: 'Инсталирани от ZIP',
      neededBy: 'Нужна за {name}',
      byAuthor: 'от {name}',
    },
    cs: {
      updateTitle: 'Aktualizace Valenced',
      updateBody: 'Neoficiální pluginy ({count}) mohou přestat fungovat.',
      keepBtn: 'Ponechat zapnuté',
      disableBtn: 'Vypnout a znovu načíst',
      noticeTitle: 'Vypnuté pluginy: {count}',
      noticeBody: 'Valenced byl aktualizován. Před obnovením počkej na jejich aktualizace.',
      restoreAction: 'Obnovit',
      okBtn: 'OK',
      confirmTitle: 'Obnovit pluginy?',
      confirmBody: 'Pokud byť jen jeden plugin není aktualizovaný, Valenced může spadnout.',
      confirmBtn: 'Obnovit a znovu načíst',
      cancelBtn: 'Zrušit',
      statusCurrent: 'Aktuální Valenced: {version}',
      disabledList: 'Vypnuté pluginy ({count})',
      restoreBtn: 'Obnovit vypnuté pluginy ({count})',
      noBackup: 'Žádné uložené pluginy k obnovení.',
      newLabel: 'Když vypnutý plugin dostane novou verzi',
      modeOff: 'Nedělat nic',
      modeNotify: 'Upozornit mě',
      modeAuto: 'Nainstalovat a obnovit',
      modeAutoSub: 'I nová verze může spadnout',
      newTitle: 'Nová verze pro pluginy: {count}',
      doneTitle: 'Aktualizované a obnovené pluginy: {count}',
      reloadBtn: 'Znovu načíst',
      checkBtn: 'Hledat nové verze',
      noneNew: 'Zatím žádná nová verze.',
      checkFailed: 'Nové verze se nepodařilo zkontrolovat.',
      keepLabel: 'Nikdy nevypínat',
      keepSub: 'Po aktualizaci Valenced zůstanou zapnuté a mohou spadnout.',
      keepRepo: 'Celý repozitář',
      noRepo: 'Nainstalováno ze ZIP',
      neededBy: 'Vyžaduje {name}',
      byAuthor: 'od {name}',
    },
    da: {
      updateTitle: 'Valenced-opdatering',
      updateBody: '{count} uofficielle plugin(s) kan gå ned.',
      keepBtn: 'Behold aktiveret',
      disableBtn: 'Deaktiver og genindlæs',
      noticeTitle: '{count} plugin(s) deaktiveret',
      noticeBody: 'Valenced er blevet opdateret. Vent på deres opdateringer, før du gendanner dem.',
      restoreAction: 'Gendan',
      okBtn: 'OK',
      confirmTitle: 'Gendan plugins?',
      confirmBody: 'Hvis bare ét plugin ikke er opdateret, kan Valenced gå ned.',
      confirmBtn: 'Gendan og genindlæs',
      cancelBtn: 'Annuller',
      statusCurrent: 'Nuværende Valenced: {version}',
      disabledList: 'Deaktiverede plugins ({count})',
      restoreBtn: 'Gendan deaktiverede plugins ({count})',
      noBackup: 'Ingen gemte plugins at gendanne.',
      newLabel: 'Når et deaktiveret plugin får en ny version',
      modeOff: 'Gør intet',
      modeNotify: 'Giv mig besked',
      modeAuto: 'Installer og gendan',
      modeAutoSub: 'En ny version kan stadig gå ned',
      newTitle: 'Ny version til {count} plugin(s)',
      doneTitle: '{count} plugin(s) opdateret og gendannet',
      reloadBtn: 'Genindlæs',
      checkBtn: 'Søg efter nye versioner',
      noneNew: 'Ingen ny version endnu.',
      checkFailed: 'Kunne ikke søge efter nye versioner.',
      keepLabel: 'Deaktiver aldrig',
      keepSub: 'De forbliver aktiveret efter en Valenced-opdatering og kan gå ned.',
      keepRepo: 'Hele repositoriet',
      noRepo: 'Installeret fra en ZIP',
      neededBy: 'Kræves af {name}',
      byAuthor: 'af {name}',
    },
    de: {
      updateTitle: 'Valenced-Update',
      updateBody: '{count} inoffizielle Plugin(s) könnten abstürzen.',
      keepBtn: 'Aktiviert lassen',
      disableBtn: 'Deaktivieren & neu laden',
      noticeTitle: '{count} Plugin(s) deaktiviert',
      noticeBody: 'Valenced wurde aktualisiert. Warte auf deren Updates, bevor du sie wiederherstellst.',
      restoreAction: 'Wiederherstellen',
      okBtn: 'OK',
      confirmTitle: 'Plugins wiederherstellen?',
      confirmBody: 'Wenn auch nur ein Plugin nicht aktualisiert ist, kann Valenced abstürzen.',
      confirmBtn: 'Wiederherstellen & neu laden',
      cancelBtn: 'Abbrechen',
      statusCurrent: 'Aktuelles Valenced: {version}',
      disabledList: 'Deaktivierte Plugins ({count})',
      restoreBtn: 'Deaktivierte Plugins wiederherstellen ({count})',
      noBackup: 'Keine gesicherten Plugins zum Wiederherstellen.',
      newLabel: 'Wenn ein deaktiviertes Plugin eine neue Version bekommt',
      modeOff: 'Nichts tun',
      modeNotify: 'Benachrichtigen',
      modeAuto: 'Installieren und wiederherstellen',
      modeAutoSub: 'Auch eine neue Version kann abstürzen',
      newTitle: 'Neue Version für {count} Plugin(s)',
      doneTitle: '{count} Plugin(s) aktualisiert und wiederhergestellt',
      reloadBtn: 'Neu laden',
      checkBtn: 'Nach neuen Versionen suchen',
      noneNew: 'Noch keine neue Version.',
      checkFailed: 'Suche nach neuen Versionen fehlgeschlagen.',
      keepLabel: 'Nie deaktivieren',
      keepSub: 'Sie bleiben nach einem Valenced-Update aktiviert und können abstürzen.',
      keepRepo: 'Ganzes Repository',
      noRepo: 'Aus einer ZIP installiert',
      neededBy: 'Benötigt von {name}',
      byAuthor: 'von {name}',
    },
    el: {
      updateTitle: 'Ενημέρωση Valenced',
      updateBody: '{count} ανεπίσημα πρόσθετα μπορεί να καταρρεύσουν.',
      keepBtn: 'Να μείνουν ενεργά',
      disableBtn: 'Απενεργοποίηση και επαναφόρτωση',
      noticeTitle: '{count} πρόσθετα απενεργοποιήθηκαν',
      noticeBody: 'Το Valenced ενημερώθηκε. Περίμενε τις ενημερώσεις τους πριν τα επαναφέρεις.',
      restoreAction: 'Επαναφορά',
      okBtn: 'OK',
      confirmTitle: 'Επαναφορά προσθέτων;',
      confirmBody: 'Αν έστω και ένα πρόσθετο δεν είναι ενημερωμένο, το Valenced μπορεί να καταρρεύσει.',
      confirmBtn: 'Επαναφορά και επαναφόρτωση',
      cancelBtn: 'Ακύρωση',
      statusCurrent: 'Τρέχον Valenced: {version}',
      disabledList: 'Απενεργοποιημένα πρόσθετα ({count})',
      restoreBtn: 'Επαναφορά απενεργοποιημένων προσθέτων ({count})',
      noBackup: 'Δεν υπάρχουν αποθηκευμένα πρόσθετα για επαναφορά.',
      newLabel: 'Όταν ένα απενεργοποιημένο πρόσθετο έχει νέα έκδοση',
      modeOff: 'Καμία ενέργεια',
      modeNotify: 'Ειδοποίησέ με',
      modeAuto: 'Εγκατάσταση και επαναφορά',
      modeAutoSub: 'Και μια νέα έκδοση μπορεί να καταρρεύσει',
      newTitle: 'Νέα έκδοση για {count} πρόσθετα',
      doneTitle: '{count} πρόσθετα ενημερώθηκαν και επανήλθαν',
      reloadBtn: 'Επαναφόρτωση',
      checkBtn: 'Έλεγχος για νέες εκδόσεις',
      noneNew: 'Δεν υπάρχει ακόμα νέα έκδοση.',
      checkFailed: 'Ο έλεγχος για νέες εκδόσεις απέτυχε.',
      keepLabel: 'Να μην απενεργοποιούνται ποτέ',
      keepSub: 'Μένουν ενεργά μετά από ενημέρωση του Valenced και μπορεί να καταρρεύσουν.',
      keepRepo: 'Όλο το αποθετήριο',
      noRepo: 'Εγκατεστημένα από ZIP',
      neededBy: 'Απαιτείται από: {name}',
      byAuthor: 'από {name}',
    },
    es: {
      updateTitle: 'Actualización de Valenced',
      updateBody: '{count} plugin(s) no oficial(es) podrían fallar.',
      keepBtn: 'Mantenerlos',
      disableBtn: 'Desactivar y recargar',
      noticeTitle: '{count} plugin(s) desactivado(s)',
      noticeBody: 'Valenced se ha actualizado. Espera a sus actualizaciones antes de restaurarlos.',
      restoreAction: 'Restaurar',
      okBtn: 'OK',
      confirmTitle: '¿Restaurar los plugins?',
      confirmBody: 'Si un solo plugin no está actualizado, Valenced puede fallar.',
      confirmBtn: 'Restaurar y recargar',
      cancelBtn: 'Cancelar',
      statusCurrent: 'Valenced actual: {version}',
      disabledList: 'Plugins desactivados ({count})',
      restoreBtn: 'Restaurar plugins desactivados ({count})',
      noBackup: 'No hay plugins guardados para restaurar.',
      newLabel: 'Cuando un plugin desactivado tenga una versión nueva',
      modeOff: 'No hacer nada',
      modeNotify: 'Avisarme',
      modeAuto: 'Instalar y restaurar',
      modeAutoSub: 'Una versión nueva también puede fallar',
      newTitle: 'Versión nueva para {count} plugin(s)',
      doneTitle: '{count} plugin(s) actualizado(s) y restaurado(s)',
      reloadBtn: 'Recargar',
      checkBtn: 'Buscar versiones nuevas',
      noneNew: 'Todavía no hay versiones nuevas.',
      checkFailed: 'No se pudieron buscar versiones nuevas.',
      keepLabel: 'No desactivar nunca',
      keepSub: 'Siguen activados tras una actualización de Valenced y pueden fallar.',
      keepRepo: 'Todo el repositorio',
      noRepo: 'Instalados desde un ZIP',
      neededBy: 'Lo necesita {name}',
      byAuthor: 'de {name}',
    },
    fi: {
      updateTitle: 'Valenced-päivitys',
      updateBody: '{count} epävirallista laajennusta voi kaatua.',
      keepBtn: 'Pidä käytössä',
      disableBtn: 'Poista käytöstä ja lataa uudelleen',
      noticeTitle: '{count} laajennusta poistettu käytöstä',
      noticeBody: 'Valenced on päivitetty. Odota niiden päivityksiä ennen palauttamista.',
      restoreAction: 'Palauta',
      okBtn: 'OK',
      confirmTitle: 'Palautetaanko laajennukset?',
      confirmBody: 'Jos edes yksi laajennus ei ole päivitetty, Valenced voi kaatua.',
      confirmBtn: 'Palauta ja lataa uudelleen',
      cancelBtn: 'Peruuta',
      statusCurrent: 'Nykyinen Valenced: {version}',
      disabledList: 'Käytöstä poistetut laajennukset ({count})',
      restoreBtn: 'Palauta käytöstä poistetut laajennukset ({count})',
      noBackup: 'Ei tallennettuja laajennuksia palautettavaksi.',
      newLabel: 'Kun käytöstä poistettu laajennus saa uuden version',
      modeOff: 'Älä tee mitään',
      modeNotify: 'Ilmoita minulle',
      modeAuto: 'Asenna ja palauta',
      modeAutoSub: 'Uusikin versio voi kaatua',
      newTitle: 'Uusi versio {count} laajennukselle',
      doneTitle: '{count} laajennusta päivitetty ja palautettu',
      reloadBtn: 'Lataa uudelleen',
      checkBtn: 'Etsi uusia versioita',
      noneNew: 'Ei vielä uutta versiota.',
      checkFailed: 'Uusien versioiden haku epäonnistui.',
      keepLabel: 'Älä koskaan poista käytöstä',
      keepSub: 'Ne pysyvät käytössä Valenced-päivityksen jälkeen ja voivat kaatua.',
      keepRepo: 'Koko varasto',
      noRepo: 'Asennettu ZIP-tiedostosta',
      neededBy: 'Tarvitsee: {name}',
      byAuthor: 'tekijä: {name}',
    },
    hi: {
      updateTitle: 'Valenced अपडेट',
      updateBody: '{count} अनौपचारिक प्लगइन क्रैश हो सकते हैं।',
      keepBtn: 'चालू रखें',
      disableBtn: 'बंद करें और रीलोड करें',
      noticeTitle: '{count} प्लगइन बंद किए गए',
      noticeBody: 'Valenced अपडेट हो गया है। बहाल करने से पहले प्लगइन के अपडेट का इंतज़ार करें।',
      restoreAction: 'बहाल करें',
      okBtn: 'ठीक है',
      confirmTitle: 'प्लगइन बहाल करें?',
      confirmBody: 'अगर एक भी प्लगइन अपडेट नहीं है, तो Valenced क्रैश हो सकता है।',
      confirmBtn: 'बहाल करें और रीलोड करें',
      cancelBtn: 'रद्द करें',
      statusCurrent: 'वर्तमान Valenced: {version}',
      disabledList: 'बंद किए गए प्लगइन ({count})',
      restoreBtn: 'बंद किए गए प्लगइन बहाल करें ({count})',
      noBackup: 'बहाल करने के लिए कोई बैकअप प्लगइन नहीं है।',
      newLabel: 'जब किसी बंद प्लगइन का नया वर्शन आए',
      modeOff: 'कुछ न करें',
      modeNotify: 'मुझे सूचित करें',
      modeAuto: 'इंस्टॉल और बहाल करें',
      modeAutoSub: 'नया वर्शन भी क्रैश हो सकता है',
      newTitle: '{count} प्लगइन का नया वर्शन',
      doneTitle: '{count} प्लगइन अपडेट और बहाल किए गए',
      reloadBtn: 'रीलोड करें',
      checkBtn: 'नए वर्शन जाँचें',
      noneNew: 'अभी कोई नया वर्शन नहीं है।',
      checkFailed: 'नए वर्शन जाँचे नहीं जा सके।',
      keepLabel: 'कभी बंद न करें',
      keepSub: 'Valenced अपडेट के बाद ये चालू रहते हैं और क्रैश हो सकते हैं।',
      keepRepo: 'पूरी रिपॉज़िटरी',
      noRepo: 'ZIP से इंस्टॉल किए गए',
      neededBy: '{name} के लिए ज़रूरी',
      byAuthor: '{name} द्वारा',
    },
    hr: {
      updateTitle: 'Nadogradnja za Valenced',
      updateBody: 'Neslužbeni dodaci ({count}) mogu se srušiti.',
      keepBtn: 'Zadrži uključeno',
      disableBtn: 'Isključi i ponovno učitaj',
      noticeTitle: 'Isključeni dodaci: {count}',
      noticeBody: 'Valenced je nadograđen. Pričekaj njihove nadogradnje prije vraćanja.',
      restoreAction: 'Vrati',
      okBtn: 'OK',
      confirmTitle: 'Vratiti dodatke?',
      confirmBody: 'Ako čak i jedan dodatak nije nadograđen, Valenced se može srušiti.',
      confirmBtn: 'Vrati i ponovno učitaj',
      cancelBtn: 'Odustani',
      statusCurrent: 'Trenutni Valenced: {version}',
      disabledList: 'Isključeni dodaci ({count})',
      restoreBtn: 'Vrati isključene dodatke ({count})',
      noBackup: 'Nema spremljenih dodataka za vraćanje.',
      newLabel: 'Kad isključeni dodatak dobije novu verziju',
      modeOff: 'Ne čini ništa',
      modeNotify: 'Obavijesti me',
      modeAuto: 'Instaliraj i vrati',
      modeAutoSub: 'I nova se verzija može srušiti',
      newTitle: 'Nova verzija za dodatke: {count}',
      doneTitle: 'Nadograđeni i vraćeni dodaci: {count}',
      reloadBtn: 'Ponovno učitaj',
      checkBtn: 'Provjeri nove verzije',
      noneNew: 'Još nema nove verzije.',
      checkFailed: 'Provjera novih verzija nije uspjela.',
      keepLabel: 'Nikad ne isključuj',
      keepSub: 'Ostaju uključeni nakon nadogradnje Valenceda i mogu se srušiti.',
      keepRepo: 'Cijeli repozitorij',
      noRepo: 'Instalirano iz ZIP-a',
      neededBy: 'Potrebno za {name}',
      byAuthor: 'autor: {name}',
    },
    hu: {
      updateTitle: 'Valenced-frissítés',
      updateBody: '{count} nem hivatalos bővítmény összeomolhat.',
      keepBtn: 'Bekapcsolva hagyom',
      disableBtn: 'Kikapcsolás és újratöltés',
      noticeTitle: '{count} bővítmény kikapcsolva',
      noticeBody: 'A Valenced frissült. Várd meg a bővítmények frissítéseit a visszaállítás előtt.',
      restoreAction: 'Visszaállítás',
      okBtn: 'OK',
      confirmTitle: 'Visszaállítod a bővítményeket?',
      confirmBody: 'Ha akár egyetlen bővítmény sincs frissítve, a Valenced összeomolhat.',
      confirmBtn: 'Visszaállítás és újratöltés',
      cancelBtn: 'Mégse',
      statusCurrent: 'Jelenlegi Valenced: {version}',
      disabledList: 'Kikapcsolt bővítmények ({count})',
      restoreBtn: 'Kikapcsolt bővítmények visszaállítása ({count})',
      noBackup: 'Nincs visszaállítható mentett bővítmény.',
      newLabel: 'Ha egy kikapcsolt bővítmény új verziót kap',
      modeOff: 'Ne tegyen semmit',
      modeNotify: 'Értesítsen',
      modeAuto: 'Telepítés és visszaállítás',
      modeAutoSub: 'Az új verzió is összeomolhat',
      newTitle: 'Új verzió {count} bővítményhez',
      doneTitle: '{count} bővítmény frissítve és visszaállítva',
      reloadBtn: 'Újratöltés',
      checkBtn: 'Új verziók keresése',
      noneNew: 'Még nincs új verzió.',
      checkFailed: 'Nem sikerült új verziókat keresni.',
      keepLabel: 'Soha ne kapcsolja ki',
      keepSub: 'A Valenced frissítése után is bekapcsolva maradnak, és összeomolhatnak.',
      keepRepo: 'Teljes tároló',
      noRepo: 'ZIP-ből telepítve',
      neededBy: 'Szükséges ehhez: {name}',
      byAuthor: 'készítő: {name}',
    },
    id: {
      updateTitle: 'Pembaruan Valenced',
      updateBody: '{count} plugin tidak resmi bisa crash.',
      keepBtn: 'Biarkan aktif',
      disableBtn: 'Nonaktifkan & muat ulang',
      noticeTitle: '{count} plugin dinonaktifkan',
      noticeBody: 'Valenced telah diperbarui. Tunggu pembaruan plugin sebelum memulihkannya.',
      restoreAction: 'Pulihkan',
      okBtn: 'OK',
      confirmTitle: 'Pulihkan plugin?',
      confirmBody: 'Jika satu plugin saja belum diperbarui, Valenced bisa crash.',
      confirmBtn: 'Pulihkan & muat ulang',
      cancelBtn: 'Batal',
      statusCurrent: 'Valenced saat ini: {version}',
      disabledList: 'Plugin nonaktif ({count})',
      restoreBtn: 'Pulihkan plugin nonaktif ({count})',
      noBackup: 'Tidak ada plugin cadangan untuk dipulihkan.',
      newLabel: 'Saat plugin nonaktif mendapat versi baru',
      modeOff: 'Jangan lakukan apa pun',
      modeNotify: 'Beri tahu saya',
      modeAuto: 'Pasang dan pulihkan',
      modeAutoSub: 'Versi baru tetap bisa crash',
      newTitle: 'Versi baru untuk {count} plugin',
      doneTitle: '{count} plugin diperbarui dan dipulihkan',
      reloadBtn: 'Muat ulang',
      checkBtn: 'Periksa versi baru',
      noneNew: 'Belum ada versi baru.',
      checkFailed: 'Gagal memeriksa versi baru.',
      keepLabel: 'Jangan pernah nonaktifkan',
      keepSub: 'Tetap aktif setelah pembaruan Valenced dan bisa crash.',
      keepRepo: 'Seluruh repositori',
      noRepo: 'Dipasang dari ZIP',
      neededBy: 'Dibutuhkan oleh {name}',
      byAuthor: 'oleh {name}',
    },
    it: {
      updateTitle: 'Aggiornamento di Valenced',
      updateBody: '{count} plugin non ufficiali potrebbero andare in crash.',
      keepBtn: 'Mantienili',
      disableBtn: 'Disattiva e ricarica',
      noticeTitle: '{count} plugin disattivati',
      noticeBody: 'Valenced è stato aggiornato. Aspetta i loro aggiornamenti prima di ripristinarli.',
      restoreAction: 'Ripristina',
      okBtn: 'OK',
      confirmTitle: 'Ripristinare i plugin?',
      confirmBody: 'Se anche un solo plugin non è aggiornato, Valenced potrebbe andare in crash.',
      confirmBtn: 'Ripristina e ricarica',
      cancelBtn: 'Annulla',
      statusCurrent: 'Valenced attuale: {version}',
      disabledList: 'Plugin disattivati ({count})',
      restoreBtn: 'Ripristina i plugin disattivati ({count})',
      noBackup: 'Nessun plugin salvato da ripristinare.',
      newLabel: 'Quando un plugin disattivato riceve una nuova versione',
      modeOff: 'Non fare nulla',
      modeNotify: 'Avvisami',
      modeAuto: 'Installa e ripristina',
      modeAutoSub: 'Anche una nuova versione può andare in crash',
      newTitle: 'Nuova versione per {count} plugin',
      doneTitle: '{count} plugin aggiornati e ripristinati',
      reloadBtn: 'Ricarica',
      checkBtn: 'Cerca nuove versioni',
      noneNew: 'Ancora nessuna nuova versione.',
      checkFailed: 'Impossibile cercare nuove versioni.',
      keepLabel: 'Non disattivare mai',
      keepSub: 'Restano attivi dopo un aggiornamento di Valenced e possono andare in crash.',
      keepRepo: 'Intero repository',
      noRepo: 'Installati da uno ZIP',
      neededBy: 'Richiesto da {name}',
      byAuthor: 'di {name}',
    },
    ja: {
      updateTitle: 'Valenced のアップデート',
      updateBody: '非公式プラグイン {count} 個がクラッシュする可能性があります。',
      keepBtn: '有効のままにする',
      disableBtn: '無効にして再読み込み',
      noticeTitle: '{count} 個のプラグインを無効にしました',
      noticeBody: 'Valenced が更新されました。復元する前に、各プラグインの更新を待ってください。',
      restoreAction: '復元',
      okBtn: 'OK',
      confirmTitle: 'プラグインを復元しますか？',
      confirmBody: '1 つでも未更新のプラグインがあると、Valenced がクラッシュする可能性があります。',
      confirmBtn: '復元して再読み込み',
      cancelBtn: 'キャンセル',
      statusCurrent: '現在の Valenced: {version}',
      disabledList: '無効なプラグイン ({count})',
      restoreBtn: '無効にしたプラグインを復元 ({count})',
      noBackup: '復元できるバックアップ済みプラグインはありません。',
      newLabel: '無効なプラグインに新しいバージョンが出たとき',
      modeOff: '何もしない',
      modeNotify: '通知する',
      modeAuto: 'インストールして復元',
      modeAutoSub: '新しいバージョンでもクラッシュする可能性があります',
      newTitle: '{count} 個のプラグインに新しいバージョンがあります',
      doneTitle: '{count} 個のプラグインを更新して復元しました',
      reloadBtn: '再読み込み',
      checkBtn: '新しいバージョンを確認',
      noneNew: '新しいバージョンはまだありません。',
      checkFailed: '新しいバージョンを確認できませんでした。',
      keepLabel: '無効にしない',
      keepSub: 'Valenced の更新後も有効のままになり、クラッシュする可能性があります。',
      keepRepo: 'リポジトリ全体',
      noRepo: 'ZIP からインストール',
      neededBy: '{name} に必要',
      byAuthor: '作者: {name}',
    },
    ko: {
      updateTitle: 'Valenced 업데이트',
      updateBody: '비공식 플러그인 {count}개가 충돌할 수 있습니다.',
      keepBtn: '계속 사용',
      disableBtn: '비활성화 후 다시 로드',
      noticeTitle: '플러그인 {count}개 비활성화됨',
      noticeBody: 'Valenced가 업데이트되었습니다. 복원하기 전에 플러그인 업데이트를 기다려 주세요.',
      restoreAction: '복원',
      okBtn: '확인',
      confirmTitle: '플러그인을 복원할까요?',
      confirmBody: '업데이트되지 않은 플러그인이 하나라도 있으면 Valenced가 충돌할 수 있습니다.',
      confirmBtn: '복원 후 다시 로드',
      cancelBtn: '취소',
      statusCurrent: '현재 Valenced: {version}',
      disabledList: '비활성화된 플러그인 ({count})',
      restoreBtn: '비활성화한 플러그인 복원 ({count})',
      noBackup: '복원할 백업된 플러그인이 없습니다.',
      newLabel: '비활성화된 플러그인의 새 버전이 나오면',
      modeOff: '아무것도 안 함',
      modeNotify: '알림 받기',
      modeAuto: '설치 후 복원',
      modeAutoSub: '새 버전도 충돌할 수 있습니다',
      newTitle: '플러그인 {count}개의 새 버전',
      doneTitle: '플러그인 {count}개 업데이트 및 복원됨',
      reloadBtn: '다시 로드',
      checkBtn: '새 버전 확인',
      noneNew: '아직 새 버전이 없습니다.',
      checkFailed: '새 버전을 확인할 수 없습니다.',
      keepLabel: '비활성화 안 함',
      keepSub: 'Valenced 업데이트 후에도 활성화된 상태로 유지되며 충돌할 수 있습니다.',
      keepRepo: '저장소 전체',
      noRepo: 'ZIP으로 설치됨',
      neededBy: '{name}에 필요',
      byAuthor: '제작: {name}',
    },
    lt: {
      updateTitle: 'Valenced naujinimas',
      updateBody: 'Neoficialūs papildiniai ({count}) gali strigti.',
      keepBtn: 'Palikti įjungtus',
      disableBtn: 'Išjungti ir įkelti iš naujo',
      noticeTitle: 'Išjungta papildinių: {count}',
      noticeBody: 'Valenced atnaujintas. Palauk jų naujinimų, kol juos atkursi.',
      restoreAction: 'Atkurti',
      okBtn: 'Gerai',
      confirmTitle: 'Atkurti papildinius?',
      confirmBody: 'Jei bent vienas papildinys neatnaujintas, Valenced gali strigti.',
      confirmBtn: 'Atkurti ir įkelti iš naujo',
      cancelBtn: 'Atšaukti',
      statusCurrent: 'Dabartinis Valenced: {version}',
      disabledList: 'Išjungti papildiniai ({count})',
      restoreBtn: 'Atkurti išjungtus papildinius ({count})',
      noBackup: 'Nėra išsaugotų papildinių, kuriuos būtų galima atkurti.',
      newLabel: 'Kai išjungtas papildinys gauna naują versiją',
      modeOff: 'Nieko nedaryti',
      modeNotify: 'Pranešti man',
      modeAuto: 'Įdiegti ir atkurti',
      modeAutoSub: 'Nauja versija irgi gali strigti',
      newTitle: 'Nauja versija papildiniams: {count}',
      doneTitle: 'Atnaujinta ir atkurta papildinių: {count}',
      reloadBtn: 'Įkelti iš naujo',
      checkBtn: 'Ieškoti naujų versijų',
      noneNew: 'Naujos versijos dar nėra.',
      checkFailed: 'Nepavyko patikrinti naujų versijų.',
      keepLabel: 'Niekada neišjungti',
      keepSub: 'Po Valenced naujinimo lieka įjungti ir gali strigti.',
      keepRepo: 'Visa saugykla',
      noRepo: 'Įdiegta iš ZIP',
      neededBy: 'Reikalingas: {name}',
      byAuthor: 'autorius: {name}',
    },
    nl: {
      updateTitle: 'Valenced-update',
      updateBody: '{count} onofficiële plug-in(s) kunnen crashen.',
      keepBtn: 'Ingeschakeld laten',
      disableBtn: 'Uitschakelen en herladen',
      noticeTitle: '{count} plug-in(s) uitgeschakeld',
      noticeBody: 'Valenced is bijgewerkt. Wacht op hun updates voordat je ze herstelt.',
      restoreAction: 'Herstellen',
      okBtn: 'OK',
      confirmTitle: 'Plug-ins herstellen?',
      confirmBody: 'Als zelfs één plug-in niet is bijgewerkt, kan Valenced crashen.',
      confirmBtn: 'Herstellen en herladen',
      cancelBtn: 'Annuleren',
      statusCurrent: 'Huidige Valenced: {version}',
      disabledList: 'Uitgeschakelde plug-ins ({count})',
      restoreBtn: 'Uitgeschakelde plug-ins herstellen ({count})',
      noBackup: 'Geen opgeslagen plug-ins om te herstellen.',
      newLabel: 'Als een uitgeschakelde plug-in een nieuwe versie krijgt',
      modeOff: 'Niets doen',
      modeNotify: 'Laat het me weten',
      modeAuto: 'Installeren en herstellen',
      modeAutoSub: 'Een nieuwe versie kan ook crashen',
      newTitle: 'Nieuwe versie voor {count} plug-in(s)',
      doneTitle: '{count} plug-in(s) bijgewerkt en hersteld',
      reloadBtn: 'Herladen',
      checkBtn: 'Zoeken naar nieuwe versies',
      noneNew: 'Nog geen nieuwe versie.',
      checkFailed: 'Kan niet zoeken naar nieuwe versies.',
      keepLabel: 'Nooit uitschakelen',
      keepSub: 'Ze blijven ingeschakeld na een Valenced-update en kunnen crashen.',
      keepRepo: 'Hele repository',
      noRepo: 'Geïnstalleerd via een ZIP',
      neededBy: 'Nodig voor {name}',
      byAuthor: 'door {name}',
    },
    no: {
      updateTitle: 'Valenced-oppdatering',
      updateBody: '{count} uoffisielle plugin(s) kan krasje.',
      keepBtn: 'Behold aktivert',
      disableBtn: 'Deaktiver og last inn på nytt',
      noticeTitle: '{count} plugin(s) deaktivert',
      noticeBody: 'Valenced er oppdatert. Vent på oppdateringene deres før du gjenoppretter dem.',
      restoreAction: 'Gjenopprett',
      okBtn: 'OK',
      confirmTitle: 'Gjenopprette plugins?',
      confirmBody: 'Hvis bare ett plugin ikke er oppdatert, kan Valenced krasje.',
      confirmBtn: 'Gjenopprett og last inn på nytt',
      cancelBtn: 'Avbryt',
      statusCurrent: 'Nåværende Valenced: {version}',
      disabledList: 'Deaktiverte plugins ({count})',
      restoreBtn: 'Gjenopprett deaktiverte plugins ({count})',
      noBackup: 'Ingen lagrede plugins å gjenopprette.',
      newLabel: 'Når et deaktivert plugin får en ny versjon',
      modeOff: 'Ikke gjør noe',
      modeNotify: 'Varsle meg',
      modeAuto: 'Installer og gjenopprett',
      modeAutoSub: 'En ny versjon kan også krasje',
      newTitle: 'Ny versjon for {count} plugin(s)',
      doneTitle: '{count} plugin(s) oppdatert og gjenopprettet',
      reloadBtn: 'Last inn på nytt',
      checkBtn: 'Se etter nye versjoner',
      noneNew: 'Ingen ny versjon ennå.',
      checkFailed: 'Kunne ikke se etter nye versjoner.',
      keepLabel: 'Aldri deaktiver',
      keepSub: 'De forblir aktivert etter en Valenced-oppdatering og kan krasje.',
      keepRepo: 'Hele repositoriet',
      noRepo: 'Installert fra en ZIP',
      neededBy: 'Kreves av {name}',
      byAuthor: 'av {name}',
    },
    pl: {
      updateTitle: 'Aktualizacja Valenced',
      updateBody: 'Wtyczki nieoficjalne ({count}) mogą przestać działać.',
      keepBtn: 'Zostaw włączone',
      disableBtn: 'Wyłącz i przeładuj',
      noticeTitle: 'Wyłączone wtyczki: {count}',
      noticeBody: 'Valenced został zaktualizowany. Poczekaj na ich aktualizacje, zanim je przywrócisz.',
      restoreAction: 'Przywróć',
      okBtn: 'OK',
      confirmTitle: 'Przywrócić wtyczki?',
      confirmBody: 'Jeśli choć jedna wtyczka nie jest zaktualizowana, Valenced może się zawiesić.',
      confirmBtn: 'Przywróć i przeładuj',
      cancelBtn: 'Anuluj',
      statusCurrent: 'Obecny Valenced: {version}',
      disabledList: 'Wyłączone wtyczki ({count})',
      restoreBtn: 'Przywróć wyłączone wtyczki ({count})',
      noBackup: 'Brak zapisanych wtyczek do przywrócenia.',
      newLabel: 'Gdy wyłączona wtyczka dostanie nową wersję',
      modeOff: 'Nic nie rób',
      modeNotify: 'Powiadom mnie',
      modeAuto: 'Zainstaluj i przywróć',
      modeAutoSub: 'Nowa wersja też może się zawiesić',
      newTitle: 'Nowa wersja wtyczek: {count}',
      doneTitle: 'Zaktualizowane i przywrócone wtyczki: {count}',
      reloadBtn: 'Przeładuj',
      checkBtn: 'Sprawdź nowe wersje',
      noneNew: 'Nie ma jeszcze nowej wersji.',
      checkFailed: 'Nie udało się sprawdzić nowych wersji.',
      keepLabel: 'Nigdy nie wyłączaj',
      keepSub: 'Pozostają włączone po aktualizacji Valenced i mogą się zawiesić.',
      keepRepo: 'Całe repozytorium',
      noRepo: 'Zainstalowane z pliku ZIP',
      neededBy: 'Wymagane przez {name}',
      byAuthor: 'autor: {name}',
    },
    pt: {
      updateTitle: 'Atualização do Valenced',
      updateBody: '{count} plugin(s) não oficial(is) podem travar.',
      keepBtn: 'Manter ativados',
      disableBtn: 'Desativar e recarregar',
      noticeTitle: '{count} plugin(s) desativado(s)',
      noticeBody: 'O Valenced foi atualizado. Aguarde as atualizações deles antes de restaurá-los.',
      restoreAction: 'Restaurar',
      okBtn: 'OK',
      confirmTitle: 'Restaurar plugins?',
      confirmBody: 'Se um único plugin não estiver atualizado, o Valenced pode travar.',
      confirmBtn: 'Restaurar e recarregar',
      cancelBtn: 'Cancelar',
      statusCurrent: 'Valenced atual: {version}',
      disabledList: 'Plugins desativados ({count})',
      restoreBtn: 'Restaurar plugins desativados ({count})',
      noBackup: 'Nenhum plugin salvo para restaurar.',
      newLabel: 'Quando um plugin desativado tiver uma nova versão',
      modeOff: 'Não fazer nada',
      modeNotify: 'Me avisar',
      modeAuto: 'Instalar e restaurar',
      modeAutoSub: 'Uma nova versão também pode travar',
      newTitle: 'Nova versão para {count} plugin(s)',
      doneTitle: '{count} plugin(s) atualizado(s) e restaurado(s)',
      reloadBtn: 'Recarregar',
      checkBtn: 'Procurar novas versões',
      noneNew: 'Ainda não há nova versão.',
      checkFailed: 'Não foi possível procurar novas versões.',
      keepLabel: 'Nunca desativar',
      keepSub: 'Continuam ativados após uma atualização do Valenced e podem travar.',
      keepRepo: 'Todo o repositório',
      noRepo: 'Instalados por ZIP',
      neededBy: 'Necessário para {name}',
      byAuthor: 'por {name}',
    },
    ro: {
      updateTitle: 'Actualizare Valenced',
      updateBody: '{count} plugin(uri) neoficiale pot cădea.',
      keepBtn: 'Păstrează-le',
      disableBtn: 'Dezactivează și reîncarcă',
      noticeTitle: '{count} plugin(uri) dezactivate',
      noticeBody: 'Valenced a fost actualizat. Așteaptă actualizările lor înainte să le restaurezi.',
      restoreAction: 'Restaurează',
      okBtn: 'OK',
      confirmTitle: 'Restaurezi pluginurile?',
      confirmBody: 'Dacă măcar un plugin nu este actualizat, Valenced poate cădea.',
      confirmBtn: 'Restaurează și reîncarcă',
      cancelBtn: 'Anulează',
      statusCurrent: 'Valenced curent: {version}',
      disabledList: 'Pluginuri dezactivate ({count})',
      restoreBtn: 'Restaurează pluginurile dezactivate ({count})',
      noBackup: 'Niciun plugin salvat de restaurat.',
      newLabel: 'Când un plugin dezactivat primește o versiune nouă',
      modeOff: 'Nu face nimic',
      modeNotify: 'Anunță-mă',
      modeAuto: 'Instalează și restaurează',
      modeAutoSub: 'Și o versiune nouă poate cădea',
      newTitle: 'Versiune nouă pentru {count} plugin(uri)',
      doneTitle: '{count} plugin(uri) actualizate și restaurate',
      reloadBtn: 'Reîncarcă',
      checkBtn: 'Caută versiuni noi',
      noneNew: 'Încă nu există o versiune nouă.',
      checkFailed: 'Nu s-au putut căuta versiuni noi.',
      keepLabel: 'Nu dezactiva niciodată',
      keepSub: 'Rămân activate după o actualizare Valenced și pot cădea.',
      keepRepo: 'Întregul depozit',
      noRepo: 'Instalate dintr-un ZIP',
      neededBy: 'Necesar pentru {name}',
      byAuthor: 'de {name}',
    },
    ru: {
      updateTitle: 'Обновление Valenced',
      updateBody: 'Неофициальные плагины ({count}) могут вызвать сбои.',
      keepBtn: 'Оставить включёнными',
      disableBtn: 'Отключить и перезагрузить',
      noticeTitle: 'Отключено плагинов: {count}',
      noticeBody: 'Valenced обновлён. Дождись обновлений плагинов, прежде чем восстанавливать их.',
      restoreAction: 'Восстановить',
      okBtn: 'ОК',
      confirmTitle: 'Восстановить плагины?',
      confirmBody: 'Если хотя бы один плагин не обновлён, Valenced может вылететь.',
      confirmBtn: 'Восстановить и перезагрузить',
      cancelBtn: 'Отмена',
      statusCurrent: 'Текущий Valenced: {version}',
      disabledList: 'Отключённые плагины ({count})',
      restoreBtn: 'Восстановить отключённые плагины ({count})',
      noBackup: 'Нет сохранённых плагинов для восстановления.',
      newLabel: 'Когда у отключённого плагина выходит новая версия',
      modeOff: 'Ничего не делать',
      modeNotify: 'Уведомить меня',
      modeAuto: 'Установить и восстановить',
      modeAutoSub: 'Новая версия тоже может вызвать сбой',
      newTitle: 'Новая версия для плагинов: {count}',
      doneTitle: 'Обновлено и восстановлено плагинов: {count}',
      reloadBtn: 'Перезагрузить',
      checkBtn: 'Проверить новые версии',
      noneNew: 'Новой версии пока нет.',
      checkFailed: 'Не удалось проверить новые версии.',
      keepLabel: 'Никогда не отключать',
      keepSub: 'Остаются включёнными после обновления Valenced и могут вызвать сбой.',
      keepRepo: 'Весь репозиторий',
      noRepo: 'Установлены из ZIP',
      neededBy: 'Требуется для {name}',
      byAuthor: 'автор: {name}',
    },
    sv: {
      updateTitle: 'Valenced-uppdatering',
      updateBody: '{count} inofficiella plugin(s) kan krascha.',
      keepBtn: 'Behåll aktiverade',
      disableBtn: 'Inaktivera och ladda om',
      noticeTitle: '{count} plugin(s) inaktiverade',
      noticeBody: 'Valenced har uppdaterats. Vänta på deras uppdateringar innan du återställer dem.',
      restoreAction: 'Återställ',
      okBtn: 'OK',
      confirmTitle: 'Återställa plugins?',
      confirmBody: 'Om ens ett plugin inte är uppdaterat kan Valenced krascha.',
      confirmBtn: 'Återställ och ladda om',
      cancelBtn: 'Avbryt',
      statusCurrent: 'Nuvarande Valenced: {version}',
      disabledList: 'Inaktiverade plugins ({count})',
      restoreBtn: 'Återställ inaktiverade plugins ({count})',
      noBackup: 'Inga sparade plugins att återställa.',
      newLabel: 'När ett inaktiverat plugin får en ny version',
      modeOff: 'Gör ingenting',
      modeNotify: 'Meddela mig',
      modeAuto: 'Installera och återställ',
      modeAutoSub: 'Även en ny version kan krascha',
      newTitle: 'Ny version för {count} plugin(s)',
      doneTitle: '{count} plugin(s) uppdaterade och återställda',
      reloadBtn: 'Ladda om',
      checkBtn: 'Sök efter nya versioner',
      noneNew: 'Ingen ny version än.',
      checkFailed: 'Det gick inte att söka efter nya versioner.',
      keepLabel: 'Inaktivera aldrig',
      keepSub: 'De förblir aktiverade efter en Valenced-uppdatering och kan krascha.',
      keepRepo: 'Hela repot',
      noRepo: 'Installerade från en ZIP',
      neededBy: 'Krävs av {name}',
      byAuthor: 'av {name}',
    },
    th: {
      updateTitle: 'อัปเดต Valenced',
      updateBody: 'ปลั๊กอินที่ไม่เป็นทางการ {count} รายการอาจพัง',
      keepBtn: 'เปิดไว้ต่อ',
      disableBtn: 'ปิดและโหลดใหม่',
      noticeTitle: 'ปิดใช้งานปลั๊กอิน {count} รายการแล้ว',
      noticeBody: 'Valenced ได้รับการอัปเดตแล้ว รอให้ปลั๊กอินอัปเดตก่อนกู้คืน',
      restoreAction: 'กู้คืน',
      okBtn: 'ตกลง',
      confirmTitle: 'กู้คืนปลั๊กอิน?',
      confirmBody: 'หากมีปลั๊กอินที่ยังไม่อัปเดตแม้แต่ตัวเดียว Valenced อาจพัง',
      confirmBtn: 'กู้คืนและโหลดใหม่',
      cancelBtn: 'ยกเลิก',
      statusCurrent: 'Valenced ปัจจุบัน: {version}',
      disabledList: 'ปลั๊กอินที่ปิดใช้งาน ({count})',
      restoreBtn: 'กู้คืนปลั๊กอินที่ปิดไว้ ({count})',
      noBackup: 'ไม่มีปลั๊กอินสำรองให้กู้คืน',
      newLabel: 'เมื่อปลั๊กอินที่ปิดไว้มีเวอร์ชันใหม่',
      modeOff: 'ไม่ต้องทำอะไร',
      modeNotify: 'แจ้งเตือนฉัน',
      modeAuto: 'ติดตั้งและกู้คืน',
      modeAutoSub: 'เวอร์ชันใหม่ก็ยังอาจพังได้',
      newTitle: 'มีเวอร์ชันใหม่สำหรับปลั๊กอิน {count} รายการ',
      doneTitle: 'อัปเดตและกู้คืนปลั๊กอิน {count} รายการแล้ว',
      reloadBtn: 'โหลดใหม่',
      checkBtn: 'ตรวจหาเวอร์ชันใหม่',
      noneNew: 'ยังไม่มีเวอร์ชันใหม่',
      checkFailed: 'ตรวจหาเวอร์ชันใหม่ไม่สำเร็จ',
      keepLabel: 'ไม่ต้องปิดใช้งาน',
      keepSub: 'จะเปิดอยู่ต่อหลังอัปเดต Valenced และอาจพังได้',
      keepRepo: 'ทั้งคลัง',
      noRepo: 'ติดตั้งจาก ZIP',
      neededBy: 'จำเป็นสำหรับ {name}',
      byAuthor: 'โดย {name}',
    },
    tr: {
      updateTitle: 'Valenced güncellemesi',
      updateBody: 'Resmî olmayan {count} eklenti çökebilir.',
      keepBtn: 'Etkin bırak',
      disableBtn: 'Devre dışı bırak ve yeniden yükle',
      noticeTitle: '{count} eklenti devre dışı bırakıldı',
      noticeBody: 'Valenced güncellendi. Geri yüklemeden önce eklentilerin güncellenmesini bekle.',
      restoreAction: 'Geri yükle',
      okBtn: 'Tamam',
      confirmTitle: 'Eklentiler geri yüklensin mi?',
      confirmBody: 'Tek bir eklenti bile güncel değilse Valenced çökebilir.',
      confirmBtn: 'Geri yükle ve yeniden yükle',
      cancelBtn: 'İptal',
      statusCurrent: 'Mevcut Valenced: {version}',
      disabledList: 'Devre dışı eklentiler ({count})',
      restoreBtn: 'Devre dışı eklentileri geri yükle ({count})',
      noBackup: 'Geri yüklenecek yedeklenmiş eklenti yok.',
      newLabel: 'Devre dışı bir eklentinin yeni sürümü çıkınca',
      modeOff: 'Hiçbir şey yapma',
      modeNotify: 'Bana bildir',
      modeAuto: 'Yükle ve geri yükle',
      modeAutoSub: 'Yeni sürüm de çökebilir',
      newTitle: '{count} eklenti için yeni sürüm',
      doneTitle: '{count} eklenti güncellendi ve geri yüklendi',
      reloadBtn: 'Yeniden yükle',
      checkBtn: 'Yeni sürümleri denetle',
      noneNew: 'Henüz yeni sürüm yok.',
      checkFailed: 'Yeni sürümler denetlenemedi.',
      keepLabel: 'Asla devre dışı bırakma',
      keepSub: 'Valenced güncellemesinden sonra etkin kalırlar ve çökebilirler.',
      keepRepo: 'Tüm depo',
      noRepo: 'ZIP dosyasından yüklenenler',
      neededBy: '{name} için gerekli',
      byAuthor: 'yapan: {name}',
    },
    uk: {
      updateTitle: 'Оновлення Valenced',
      updateBody: 'Неофіційні плагіни ({count}) можуть спричинити збої.',
      keepBtn: 'Залишити ввімкненими',
      disableBtn: 'Вимкнути й перезавантажити',
      noticeTitle: 'Вимкнено плагінів: {count}',
      noticeBody: 'Valenced оновлено. Дочекайся оновлень плагінів, перш ніж відновлювати їх.',
      restoreAction: 'Відновити',
      okBtn: 'OK',
      confirmTitle: 'Відновити плагіни?',
      confirmBody: 'Якщо хоча б один плагін не оновлено, Valenced може вилетіти.',
      confirmBtn: 'Відновити й перезавантажити',
      cancelBtn: 'Скасувати',
      statusCurrent: 'Поточний Valenced: {version}',
      disabledList: 'Вимкнені плагіни ({count})',
      restoreBtn: 'Відновити вимкнені плагіни ({count})',
      noBackup: 'Немає збережених плагінів для відновлення.',
      newLabel: 'Коли у вимкненого плагіна виходить нова версія',
      modeOff: 'Нічого не робити',
      modeNotify: 'Сповістити мене',
      modeAuto: 'Встановити й відновити',
      modeAutoSub: 'Нова версія теж може спричинити збій',
      newTitle: 'Нова версія для плагінів: {count}',
      doneTitle: 'Оновлено й відновлено плагінів: {count}',
      reloadBtn: 'Перезавантажити',
      checkBtn: 'Перевірити нові версії',
      noneNew: 'Нової версії поки немає.',
      checkFailed: 'Не вдалося перевірити нові версії.',
      keepLabel: 'Ніколи не вимикати',
      keepSub: 'Залишаються ввімкненими після оновлення Valenced і можуть спричинити збій.',
      keepRepo: 'Увесь репозиторій',
      noRepo: 'Встановлені з ZIP',
      neededBy: 'Потрібен для {name}',
      byAuthor: 'автор: {name}',
    },
    vi: {
      updateTitle: 'Cập nhật Valenced',
      updateBody: '{count} plugin không chính thức có thể gặp sự cố.',
      keepBtn: 'Giữ bật',
      disableBtn: 'Tắt và tải lại',
      noticeTitle: 'Đã tắt {count} plugin',
      noticeBody: 'Valenced đã được cập nhật. Hãy chờ plugin cập nhật trước khi khôi phục.',
      restoreAction: 'Khôi phục',
      okBtn: 'OK',
      confirmTitle: 'Khôi phục plugin?',
      confirmBody: 'Chỉ cần một plugin chưa cập nhật, Valenced có thể gặp sự cố.',
      confirmBtn: 'Khôi phục và tải lại',
      cancelBtn: 'Hủy',
      statusCurrent: 'Valenced hiện tại: {version}',
      disabledList: 'Plugin đã tắt ({count})',
      restoreBtn: 'Khôi phục plugin đã tắt ({count})',
      noBackup: 'Không có plugin sao lưu nào để khôi phục.',
      newLabel: 'Khi plugin đã tắt có phiên bản mới',
      modeOff: 'Không làm gì',
      modeNotify: 'Thông báo cho tôi',
      modeAuto: 'Cài đặt và khôi phục',
      modeAutoSub: 'Phiên bản mới vẫn có thể gặp sự cố',
      newTitle: 'Phiên bản mới cho {count} plugin',
      doneTitle: 'Đã cập nhật và khôi phục {count} plugin',
      reloadBtn: 'Tải lại',
      checkBtn: 'Kiểm tra phiên bản mới',
      noneNew: 'Chưa có phiên bản mới.',
      checkFailed: 'Không thể kiểm tra phiên bản mới.',
      keepLabel: 'Không bao giờ tắt',
      keepSub: 'Chúng vẫn bật sau khi cập nhật Valenced và có thể gặp sự cố.',
      keepRepo: 'Toàn bộ kho',
      noRepo: 'Cài đặt từ ZIP',
      neededBy: 'Cần cho {name}',
      byAuthor: 'bởi {name}',
    },
    'zh-cn': {
      updateTitle: 'Valenced 更新',
      updateBody: '{count} 个非官方插件可能会崩溃。',
      keepBtn: '保持启用',
      disableBtn: '禁用并重新加载',
      noticeTitle: '已禁用 {count} 个插件',
      noticeBody: 'Valenced 已更新。请等待插件更新后再恢复。',
      restoreAction: '恢复',
      okBtn: '确定',
      confirmTitle: '恢复插件？',
      confirmBody: '只要有一个插件未更新，Valenced 就可能崩溃。',
      confirmBtn: '恢复并重新加载',
      cancelBtn: '取消',
      statusCurrent: '当前 Valenced：{version}',
      disabledList: '已禁用的插件 ({count})',
      restoreBtn: '恢复已禁用的插件 ({count})',
      noBackup: '没有可恢复的已备份插件。',
      newLabel: '已禁用的插件有新版本时',
      modeOff: '不执行任何操作',
      modeNotify: '通知我',
      modeAuto: '安装并恢复',
      modeAutoSub: '新版本仍可能崩溃',
      newTitle: '{count} 个插件有新版本',
      doneTitle: '已更新并恢复 {count} 个插件',
      reloadBtn: '重新加载',
      checkBtn: '检查新版本',
      noneNew: '暂无新版本。',
      checkFailed: '无法检查新版本。',
      keepLabel: '永不禁用',
      keepSub: 'Valenced 更新后它们会保持启用，可能会崩溃。',
      keepRepo: '整个仓库',
      noRepo: '通过 ZIP 安装',
      neededBy: '{name} 需要它',
      byAuthor: '作者：{name}',
    },
    'zh-tw': {
      updateTitle: 'Valenced 更新',
      updateBody: '{count} 個非官方外掛可能會當機。',
      keepBtn: '保持啟用',
      disableBtn: '停用並重新載入',
      noticeTitle: '已停用 {count} 個外掛',
      noticeBody: 'Valenced 已更新。請等待外掛更新後再還原。',
      restoreAction: '還原',
      okBtn: '確定',
      confirmTitle: '還原外掛？',
      confirmBody: '只要有一個外掛未更新，Valenced 就可能當機。',
      confirmBtn: '還原並重新載入',
      cancelBtn: '取消',
      statusCurrent: '目前的 Valenced：{version}',
      disabledList: '已停用的外掛 ({count})',
      restoreBtn: '還原已停用的外掛 ({count})',
      noBackup: '沒有可還原的已備份外掛。',
      newLabel: '已停用的外掛有新版本時',
      modeOff: '不執行任何動作',
      modeNotify: '通知我',
      modeAuto: '安裝並還原',
      modeAutoSub: '新版本仍可能當機',
      newTitle: '{count} 個外掛有新版本',
      doneTitle: '已更新並還原 {count} 個外掛',
      reloadBtn: '重新載入',
      checkBtn: '檢查新版本',
      noneNew: '目前沒有新版本。',
      checkFailed: '無法檢查新版本。',
      keepLabel: '永不停用',
      keepSub: 'Valenced 更新後會保持啟用，可能會當機。',
      keepRepo: '整個儲存庫',
      noRepo: '透過 ZIP 安裝',
      neededBy: '{name} 需要它',
      byAuthor: '作者：{name}',
    },
  }

  function dbg() {}

  let runtimeV = null

  function hasNative(x) {
    try {
      return !!(x && x.modules && x.modules.native && x.modules.native.callNativeMethodSync)
    } catch (e) {
      return false
    }
  }

  // The plugin-scoped `valenced` may lack modules.native: pick the first candidate that has it.
  function getV(api) {
    const cands = []
    try {
      if (api && api.unscoped) cands.push(api.unscoped)
    } catch (e) {}
    try {
      if (typeof globalThis !== 'undefined' && globalThis.valenced) cands.push(globalThis.valenced)
    } catch (e) {}
    try {
      if (typeof valenced !== 'undefined' && valenced) cands.push(valenced)
    } catch (e) {}
    for (let i = 0; i < cands.length; i++) {
      if (hasNative(cands[i])) return cands[i]
    }
    return cands[0]
  }

  // Locales Discord -> clés de STRINGS (en-US/en-GB -> en, es-419 -> es, pt-BR -> pt, sv-SE -> sv, zh-CN/zh-TW, no/nb/nn -> no)
  function resolveLang(loc) {
    const l = String(loc || '').toLowerCase().replace(/_/g, '-')
    if (STRINGS[l]) return l
    if (l.indexOf('zh') === 0) return /tw|hk|mo|hant/.test(l) ? 'zh-tw' : 'zh-cn'
    const base = l.split('-')[0]
    if (base === 'nb' || base === 'nn') return 'no'
    if (STRINGS[base]) return base
    return 'en'
  }

  function detectLang(v) {
    try {
      const i18n = v?.discord?.modules?.i18n || v?.modules?.discord?.i18n
      const loc =
        i18n?.getLocale?.() ||
        v?.react?.ReactNative?.NativeModules?.I18nManager?.localeIdentifier ||
        (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().locale) ||
        'en'
      return resolveLang(loc)
    } catch (e) {}
    return 'en'
  }

  function t(v, key, vars) {
    const lang = detectLang(v)
    let str = (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        str = str.replace('{' + k + '}', String(vars[k]))
      })
    }
    return str
  }

  function createDefaultState() {
    return {
      lastVersion: null,
      disabledBackup: {},
      pendingNotice: null,
      onNewVersion: 'off', // 'off' | 'notify' | 'auto'
      notified: {},
      bannerHidden: false,
      keepPlugins: [],
      keepRepos: [],
    }
  }

  function statePath(v) {
    return v.plugins.constants.pluginStorageDirFor(SELF_ID) + '/state.json'
  }

  function readState(v) {
    try {
      const fs = v.modules.native.fs
      const file = statePath(v)
      if (!fs.existsSync(file)) return createDefaultState()
      const parsed = JSON.parse(fs.readFileSync(file))
      if (!parsed || typeof parsed !== 'object') return createDefaultState()
      return {
        lastVersion: typeof parsed.lastVersion === 'string' ? parsed.lastVersion : null,
        disabledBackup:
          parsed.disabledBackup && typeof parsed.disabledBackup === 'object'
            ? parsed.disabledBackup
            : {},
        pendingNotice:
          parsed.pendingNotice && typeof parsed.pendingNotice === 'object'
            ? parsed.pendingNotice
            : null,
        onNewVersion: parsed.onNewVersion === 'notify' || parsed.onNewVersion === 'auto' ? parsed.onNewVersion : 'off',
        notified: parsed.notified && typeof parsed.notified === 'object' ? parsed.notified : {},
        bannerHidden: parsed.bannerHidden === true,
        keepPlugins: Array.isArray(parsed.keepPlugins) ? parsed.keepPlugins : [],
        keepRepos: Array.isArray(parsed.keepRepos) ? parsed.keepRepos : [],
      }
    } catch (e) {
      dbg('readState ERR ' + e)
      return createDefaultState()
    }
  }

  function saveState(v, next) {
    try {
      v.modules.native.fs.writeFileSync(statePath(v), JSON.stringify(next))
    } catch (e) {
      dbg('saveState ERR ' + e)
    }
  }

  function updateState(v, patch) {
    const next = Object.assign({}, readState(v), patch)
    saveState(v, next)
    return next
  }

  function getCurrentVersion(v) {
    try {
      const info = v.modules.native.getBridgeInfo()
      if (info && info.version != null) return String(info.version)
    } catch (e) {}
    try {
      const raw = v.modules.native.callNativeMethodSync('valenced.info', [])
      const info = raw && raw.result !== undefined ? raw.result : raw
      if (info && info.version != null) return String(info.version)
    } catch (e) {}
    return null
  }

  function getActiveSlot(v) {
    try {
      const parts = v.plugins.constants.pluginStorageDirFor(SELF_ID).split('/').filter(Boolean)
      if (parts.length >= 2) return parts[parts.length - 2]
    } catch (e) {}
    return 'primary'
  }

  function readPluginList(v) {
    const raw = v.modules.native.callNativeMethodSync('valenced.plugins.list', [])
    const list = raw && raw.result !== undefined ? raw.result : raw
    return Array.isArray(list) ? list : []
  }

  function readPluginStates(v) {
    const raw = v.modules.native.callNativeMethodSync('valenced.plugins.states.read', [])
    const slots = raw && raw.result !== undefined ? raw.result : raw
    if (!slots || typeof slots !== 'object') return {}
    const active = getActiveSlot(v)
    if (slots[active] && typeof slots[active] === 'object') return slots[active]
    if (slots.primary && typeof slots.primary === 'object') return slots.primary
    const first = Object.values(slots)[0]
    return first && typeof first === 'object' ? first : {}
  }

  function isUnofficialTarget(entry) {
    const id = entry && entry.manifest && entry.manifest.id
    if (!id || id === SELF_ID) return false
    if (entry.internal || entry.essential || entry.api) return false
    if (id.startsWith('valenced.') && entry.source && entry.source.repo === COMMUNITY_REPO) {
      return false
    }
    return true
  }

  function repoOf(entry) {
    return (entry.source && entry.source.repo) || ''
  }

  // Excluded by the user, plus what they need: Valenced disables a plugin when one it requires is disabled.
  // -> { id: true, or the ID of the plugin that needs it }
  function keptIds(v, list) {
    const state = readState(v)
    const byId = {}
    list.forEach(function (e) {
      if (e && e.manifest && e.manifest.id) byId[e.manifest.id] = e
    })
    const kept = {}
    const keep = function (id, neededBy) {
      if (!byId[id] || kept[id] === true || (kept[id] && neededBy)) return
      const known = Boolean(kept[id])
      kept[id] = neededBy || true
      if (known) return
      const deps = byId[id].manifest.dependencies || {}
      Object.keys(deps).forEach(function (dep) {
        if (!(deps[dep] && deps[dep].optional)) keep(dep, id)
      })
    }
    Object.keys(byId).forEach(function (id) {
      if (state.keepPlugins.indexOf(id) >= 0 || state.keepRepos.indexOf(repoOf(byId[id])) >= 0) keep(id)
    })
    return kept
  }

  // Backed up, still installed, and not turned back on by hand
  function stillDisabled(v) {
    const states = readPluginStates(v)
    const installed = {}
    readPluginList(v).forEach(function (e) {
      if (e && e.manifest) installed[e.manifest.id] = true
    })
    return Object.keys(readState(v).disabledBackup).filter(function (id) {
      return installed[id] && !(states[id] && states[id].enabled === true)
    })
  }

  function setPluginEnabled(v, id, enabled, requiredByUser) {
    dbg('setEnabled ' + id + ' ' + enabled)
    return v.modules.native
      .callNativeMethod('valenced.plugins.setEnabled', [id, enabled, requiredByUser])
      .then(
        function (res) {
          dbg('setEnabled done ' + id + ' res=' + JSON.stringify(res))
          return !(res && res.error)
        },
        function (err) {
          dbg('setEnabled REJECT ' + id + ' ' + err)
          return false
        }
      )
  }

  function runSequential(items, task, done) {
    const succeeded = []
    const failed = []
    let chain = Promise.resolve()
    // forEach gives each callback its own scope: loop-scoped closures captured the
    // last item on this runtime (all calls hit the same plugin id).
    items.forEach(function (item) {
      chain = chain.then(function () {
        return task(item).then(function (ok) {
          if (ok) succeeded.push(item)
          else failed.push(item)
        })
      })
    })
    chain.then(function () {
      done(succeeded, failed)
    })
  }

  function collectEnabledTargets(v) {
    const list = readPluginList(v)
    const states = readPluginStates(v)
    const targets = []
    const kept = keptIds(v, list)
    for (let i = 0; i < list.length; i++) {
      const entry = list[i]
      const id = entry && entry.manifest && entry.manifest.id
      if (!id || kept[id] || !isUnofficialTarget(entry)) continue
      const st = states[id]
      if (st && st.enabled === true) {
        targets.push({ id: id, requiredByUser: Boolean(st.requiredByUser), version: String(entry.manifest.version) })
      }
    }
    return targets
  }

  function doDisable(v, toVersion) {
    suppressNativeAlerts(v)
    let targets = []
    try {
      targets = collectEnabledTargets(v)
    } catch (e) {
      dbg('collectEnabledTargets ERR ' + e)
    }
    runSequential(
      targets,
      function (target) {
        return setPluginEnabled(v, target.id, false, false)
      },
      function (succeeded, failed) {
        const latest = readState(v)
        const nextBackup = Object.assign({}, latest.disabledBackup)
        succeeded.forEach(function (item) {
          nextBackup[item.id] = { requiredByUser: item.requiredByUser, version: item.version }
        })
        updateState(v, {
          lastVersion: toVersion,
          disabledBackup: nextBackup,
          bannerHidden: false,
          // Affiché une seule fois après le rechargement (voir start)
          pendingNotice: succeeded.length > 0 ? { count: succeeded.length } : null,
        })
        // Désactiver à chaud re-render l'UI en cours de route : on recharge tout de suite.
        reloadNow(v)
      }
    )
  }

  function restoreBackedUpPlugins(v, onComplete, onlyIds) {
    const state = readState(v)
    const entries = (onlyIds || Object.keys(state.disabledBackup)).map(function (id) {
      const data = state.disabledBackup[id]
      return { id: id, requiredByUser: Boolean(data && data.requiredByUser) }
    })

    if (entries.length === 0) {
      onComplete([], [])
      return
    }

    runSequential(
      entries,
      function (entry) {
        return setPluginEnabled(v, entry.id, true, entry.requiredByUser)
      },
      function (succeeded, failed) {
        const latest = readState(v)
        const nextBackup = Object.assign({}, latest.disabledBackup)
        for (let i = 0; i < succeeded.length; i++) {
          delete nextBackup[succeeded[i].id]
        }
        updateState(v, { disabledBackup: nextBackup })
        onComplete(succeeded, failed)
      }
    )
  }

  // Popup au style Discord (AlertModal natif). Repli sur Alert.alert si les modules sont introuvables.
  // buttons: [{ text, variant: 'primary' | 'secondary', onPress }]
  let alertSeq = 0
  function showDiscordAlert(v, title, body, buttons) {
    const key = 'update-guard-' + ++alertSeq
    try {
      const Design = v.discord && v.discord.design && v.discord.design.Design
      const actions = v.discord && v.discord.actions && v.discord.actions.AlertActionCreators
      const rt = v.react && v.react.ReactJSXRuntime
      const AlertModal = Design && Design.AlertModal
      const AlertActionButton = Design && Design.AlertActionButton
      const DText = Design && Design.Text
      if (!AlertModal || !AlertActionButton || !DText || !actions || !actions.openAlert || !rt) {
        throw new Error('discord alert modules missing')
      }
      const close = function () {
        try {
          const fn = actions.dismissAlert || actions.closeAlert
          if (fn) fn.call(actions, key)
        } catch (e) {}
      }
      const buttonEls = buttons.map(function (b, i) {
        return rt.jsx(
          AlertActionButton,
          {
            text: b.text,
            variant: b.variant || 'secondary',
            onPress: function () {
              close()
              if (b.onPress) {
                try {
                  b.onPress()
                } catch (e) {
                  dbg('alert button ERR ' + e)
                }
              }
            },
          },
          key + '-btn-' + i
        )
      })
      actions.openAlert(
        key,
        rt.jsx(AlertModal, {
          title: title,
          extraContent: rt.jsx(DText, { variant: 'text-sm/normal', children: body }),
          actions: rt.jsx(rt.Fragment, { children: buttonEls }),
        })
      )
      return
    } catch (e) {
      dbg('discord alert fallback: ' + e)
    }
    // Repli natif
    v.react.ReactNative.Alert.alert(
      title,
      body,
      buttons.map(function (b) {
        return {
          text: b.text,
          style: b.variant === 'primary' ? 'default' : 'cancel',
          onPress: b.onPress,
        }
      }),
      { cancelable: false }
    )
  }

  // Valenced affiche son propre popup « Recharger / Pas maintenant » quand on (dés)active un plugin.
  // On le masque pendant l'opération, puisqu'on recharge l'app nous-mêmes juste après.
  let suppressUntil = 0
  const alertRestorers = []

  function suppressNativeAlerts(v) {
    suppressUntil = Date.now() + 15000
    if (alertRestorers.length > 0) return
    const wrap = function (obj, name) {
      try {
        if (!obj || typeof obj[name] !== 'function') return
        const orig = obj[name]
        const wrapped = function () {
          if (Date.now() < suppressUntil) return
          return orig.apply(this, arguments)
        }
        obj[name] = wrapped
        alertRestorers.push(function () {
          if (obj[name] === wrapped) obj[name] = orig
        })
      } catch (e) {}
    }
    wrap(v.discord && v.discord.actions && v.discord.actions.AlertActionCreators, 'openAlert')
    wrap(v.discord && v.discord.actions && v.discord.actions.ToastActionCreators, 'open')
    wrap(v.react && v.react.ReactNative && v.react.ReactNative.Alert, 'alert')
    if (typeof setTimeout === 'function') {
      setTimeout(function () {
        while (alertRestorers.length > 0) {
          try {
            alertRestorers.pop()()
          } catch (e) {}
        }
      }, 15000)
    }
  }

  function restoreAndReload(v) {
    suppressNativeAlerts(v)
    restoreBackedUpPlugins(v, function () {
      reloadNow(v)
    })
  }

  function showRestoreConfirm(v) {
    showDiscordAlert(v, t(v, 'confirmTitle'), t(v, 'confirmBody'), [
      {
        text: t(v, 'confirmBtn'),
        variant: 'primary',
        onPress: function () {
          restoreAndReload(v)
        },
      },
      { text: t(v, 'cancelBtn'), variant: 'secondary' },
    ])
  }

  // Affiché une seule fois, au démarrage qui suit le rechargement.
  function showNotice(v, count) {
    showDiscordAlert(v, t(v, 'noticeTitle', { count: count }), t(v, 'noticeBody'), [
      { text: t(v, 'okBtn'), variant: 'primary' },
      {
        text: t(v, 'restoreAction'),
        variant: 'secondary',
        onPress: function () {
          setTimeout(function () {
            showRestoreConfirm(v)
          }, 200)
        },
      },
    ])
  }

  function reloadNow(v) {
    // Petit délai pour laisser le state.json s'écrire, mais assez court pour passer avant un re-render.
    if (typeof setTimeout === 'function') setTimeout(function () { reloadSafe(v) }, 100)
    else reloadSafe(v)
  }

  function reloadSafe(v) {
    try {
      v.modules.native.app.reloadApp()
    } catch (e) {}
  }

  // --- New versions of the plugins we disabled ---
  // Valenced's own bridge methods: they answer { result } or { error }
  function callPlugins(v, method, args) {
    return v.modules.native.callNativeMethod('valenced.plugins.' + method, args).then(function (raw) {
      if (raw && raw.error) throw new Error(raw.error.message || String(raw.error))
      return raw && raw.result !== undefined ? raw.result : raw
    })
  }

  // -> { found: [{ id, version, install }], failed: true if a repository could not be reached }
  async function findNewVersions(v) {
    const entries = {}
    readPluginList(v).forEach(function (e) {
      if (e && e.manifest && e.manifest.id) entries[e.manifest.id] = e
    })
    const backup = readState(v).disabledBackup
    const ids = stillDisabled(v)
    if (!ids.length) return { found: [], failed: false }

    // disabled by an older Update Guard: compare with today's version from now on
    const unknown = ids.filter(function (id) { return !backup[id].version })
    if (unknown.length) {
      unknown.forEach(function (id) { backup[id].version = String(entries[id].manifest.version) })
      updateState(v, { disabledBackup: backup })
    }

    // Valenced may have updated them itself already
    const found = []
    ids.forEach(function (id) {
      const version = String(entries[id].manifest.version)
      if (version !== backup[id].version) found.push({ id: id, version: version, install: false })
    })

    const repos = ids
      .map(function (id) { return entries[id].source && entries[id].source.repo })
      .filter(function (url, i, all) { return /^https?:/.test(url || '') && all.indexOf(url) === i })
    let failed = false
    await Promise.all(repos.map(function (url) {
      return callPlugins(v, 'repos.refresh', [url]).catch(function () { failed = true })
    }))
    const updates = await callPlugins(v, 'listUpdates', [])
    updates.forEach(function (u) {
      if (ids.indexOf(u.id) < 0 || u.blocker) return
      // same rule as Valenced: leave out what would break another plugin
      if ((u.warnings || []).some(function (w) { return w.type === 'breaks' || w.type === 'conflict' })) return
      const known = found.find(function (f) { return f.id === u.id })
      if (known) Object.assign(known, { version: u.available, install: true })
      else found.push({ id: u.id, version: u.available, install: true })
    })
    return { found: found, failed: failed }
  }

  // Nothing starts before the reload, so the old version never runs in between.
  async function installAndRestore(v, found) {
    const ready = []
    await Promise.all(found.map(async function (f) {
      try {
        if (f.install) {
          const plan = await callPlugins(v, 'planInstall', [f.id, { skipMissingOptionals: true }])
          await callPlugins(v, 'install', [plan])
        }
        ready.push(f.id)
      } catch (e) {
        console.warn('[Update Guard] update failed: ' + f.id, e)
      }
    }))
    if (!ready.length) return []
    suppressNativeAlerts(v)
    return new Promise(function (resolve) {
      restoreBackedUpPlugins(v, function (succeeded) {
        suppressUntil = 0
        resolve(succeeded.map(function (s) { return s.id }))
      }, ready)
    })
  }

  function nameList(v, ids) {
    const names = getPluginNames(v)
    return ids.map(function (id) { return names[id] || id }).join(', ')
  }

  let checking = false
  // manual: asked from the settings, so always answer
  async function checkNewVersions(v, manual) {
    const mode = readState(v).onNewVersion
    if (checking || (!manual && mode === 'off')) return
    checking = true
    try {
      const res = await findNewVersions(v)
      const say = function (key) {
        showDiscordAlert(v, 'Update Guard', t(v, key), [{ text: t(v, 'okBtn'), variant: 'primary' }])
      }
      if (!res.found.length) {
        if (manual) say(res.failed ? 'checkFailed' : 'noneNew')
        return
      }

      if (mode === 'auto' && !manual) {
        const done = await installAndRestore(v, res.found)
        if (done.length) {
          // no surprise reload: it would cut a call or a message being written
          showDiscordAlert(v, t(v, 'doneTitle', { count: done.length }), nameList(v, done), [
            { text: t(v, 'reloadBtn'), variant: 'primary', onPress: function () { reloadNow(v) } },
            { text: t(v, 'okBtn'), variant: 'secondary' },
          ])
        }
        return
      }

      // one notification per version
      const notified = readState(v).notified
      if (!manual && res.found.every(function (f) { return notified[f.id] === f.version })) return
      const seen = {}
      res.found.forEach(function (f) { seen[f.id] = f.version })
      updateState(v, { notified: seen })
      const ids = res.found.map(function (f) { return f.id })
      showDiscordAlert(v, t(v, 'newTitle', { count: ids.length }), nameList(v, ids) + '\n' + t(v, 'modeAutoSub'), [
        {
          text: t(v, 'confirmBtn'),
          variant: 'primary',
          onPress: function () {
            installAndRestore(v, res.found).then(function (done) {
              if (done.length) reloadNow(v)
              else say('checkFailed')
            })
          },
        },
        { text: t(v, 'cancelBtn'), variant: 'secondary' },
      ])
    } catch (e) {
      console.warn('[Update Guard] check failed', e)
      if (manual) showDiscordAlert(v, 'Update Guard', t(v, 'checkFailed'), [{ text: t(v, 'okBtn'), variant: 'primary' }])
    } finally {
      checking = false
    }
  }

  function showUpdatePrompt(v, prompt) {
    showDiscordAlert(v, t(v, 'updateTitle'), t(v, 'updateBody', { count: prompt.count }), [
      {
        text: t(v, 'disableBtn'),
        variant: 'primary',
        onPress: function () {
          doDisable(v, prompt.to)
        },
      },
      {
        text: t(v, 'keepBtn'),
        variant: 'secondary',
        onPress: function () {
          updateState(v, { lastVersion: prompt.to })
        },
      },
    ])
  }

  function getPluginNames(v) {
    const names = {}
    try {
      readPluginList(v).forEach(function (entry) {
        const m = entry && entry.manifest
        if (m && m.id) names[m.id] = m.name || m.id
      })
    } catch (e) {}
    return names
  }

  // Couleur du thème Discord (repli sur une valeur fixe si les tokens sont introuvables)
  function themeColor(v, names, fallback) {
    try {
      const T = v.discord.common.tokens.Tokens.default
      const theme = v.discord.flux.Stores.ThemeStore.theme
      for (let i = 0; i < names.length; i++) {
        if (T.colors[names[i]]) return T.internal.resolveSemanticColor(theme, T.colors[names[i]])
      }
    } catch (e) {}
    return fallback
  }

  // --- Message at the top of Valenced's Plugins page ---
  function RestoreBanner() {
    const v = runtimeV
    const React = v.react.React
    const RN = v.react.ReactNative
    const D = v.discord.design.Design
    const h = React.createElement
    const redraw = React.useState(0)[1]
    const count = readState(v).bannerHidden ? 0 : stillDisabled(v).length
    if (!count) return null
    return h(
      RN.View,
      { style: { paddingHorizontal: 16, paddingTop: 16 } },
      h(
        D.Card,
        null,
        h(
          D.Stack,
          { spacing: 12 },
          h(
            RN.View,
            { style: { flexDirection: 'row', alignItems: 'center', gap: 8 } },
            h(RN.View, { style: { flex: 1 } }, h(D.Text, { variant: 'body-md/semibold' }, t(v, 'noticeTitle', { count: count }))),
            h(
              RN.Pressable,
              {
                hitSlop: 14,
                accessibilityRole: 'button',
                accessibilityLabel: t(v, 'cancelBtn'),
                onPress: function () {
                  updateState(v, { bannerHidden: true })
                  redraw(function (n) { return n + 1 })
                },
              },
              h(RN.Text, { style: { color: themeColor(v, ['TEXT_MUTED', 'CHANNEL_ICON'], '#949ba4'), fontSize: 16 } }, '\u2715')
            )
          ),
          h(D.Text, { variant: 'body-sm/medium' }, t(v, 'noticeBody')),
          h(D.Button, { size: 'sm', text: t(v, 'restoreAction'), onPress: function () { showRestoreConfirm(v) } }),
          h(D.Button, { size: 'sm', variant: 'secondary', text: t(v, 'checkBtn'), onPress: function () { checkNewVersions(v, true) } })
        )
      )
    )
  }

  // Wraps the page where Discord looks it up, its content is left alone.
  function addBanner(v, onCleanup) {
    const settings = v.discord.modules.settings
    const finders = v.modules.finders
    const patch = function () {
      try {
        const found = finders.lookupModule(finders.filters.withProps('SETTING_RENDERER_CONFIG'))
        const item = found && found[0] && found[0].SETTING_RENDERER_CONFIG.ValencedPlugins
        if (!item || !item.screen || typeof item.screen.getComponent !== 'function') throw new Error('Plugins page not found')
        const screen = item.screen
        const original = screen.getComponent
        const React = v.react.React
        const h = React.createElement
        // This is the page people use to fix things: if the message fails, only the message goes.
        class Safe extends React.Component {
          constructor(props) {
            super(props)
            this.state = { failed: false }
          }
          static getDerivedStateFromError() {
            return { failed: true }
          }
          componentDidCatch(e) {
            console.warn('[Update Guard] message on the Plugins page failed', e)
          }
          render() {
            return this.state.failed ? null : this.props.children
          }
        }
        let page = null
        let wrapped = null
        const getComponent = function () {
          const current = original.apply(this, arguments)
          // same component every time, or the page would remount on each render
          if (current !== page) {
            page = current
            wrapped = function PluginsPageWithBanner(props) {
              return h(v.react.ReactNative.View, { style: { flex: 1 } }, h(Safe, null, h(RestoreBanner)), h(current, props))
            }
          }
          return wrapped
        }
        screen.getComponent = getComponent
        onCleanup(function () {
          if (screen.getComponent === getComponent) screen.getComponent = original
          settings.refreshSettings()
        })
        settings.refreshSettings()
      } catch (e) {
        console.warn('[Update Guard] no message on the Plugins page', e)
      }
    }
    // Valenced adds its own pages right after this event
    onCleanup(settings.onSettingsModulesLoaded(function () { setTimeout(patch, 0) }))
  }

  // Which plugins are never disabled: one card per repository, folded
  function KeepList(props) {
    const v = props.v
    const colors = props.colors
    const styles = props.styles
    const React = v.react.React
    const RN = v.react.ReactNative
    const h = React.createElement
    const FormSwitch = v.discord.design.FormSwitch
    const repoNames = React.useState({})
    const open = React.useState({})
    const redraw = React.useState(0)[1]
    React.useEffect(function () {
      callPlugins(v, 'repos.list', []).then(function (repos) {
        const names = {}
        repos.forEach(function (r) { names[r.url] = r.name })
        repoNames[1](names)
      }).catch(function () {})
    }, [])

    const state = readState(v)
    const list = readPluginList(v)
    const kept = keptIds(v, list)
    const pluginNames = getPluginNames(v)
    const groups = {}
    list.filter(isUnofficialTarget).forEach(function (e) {
      const url = repoOf(e)
      ;(groups[url] = groups[url] || []).push(e.manifest)
    })
    const set = function (key, id, on) {
      const others = readState(v)[key].filter(function (x) { return x !== id })
      updateState(v, { [key]: on ? others.concat(id) : others })
      redraw(function (n) { return n + 1 })
    }

    const pluginRow = function (m, whole) {
      const on = Boolean(kept[m.id])
      // manifest format: Name <Discord ID> (link)
      const author = String(m.author || '').split(/[<(]/)[0].trim()
      // kept by its repository, or by a plugin that needs it
      const locked = whole || (on && kept[m.id] !== true)
      return h(
        RN.Pressable,
        {
          key: m.id,
          disabled: locked,
          accessibilityRole: 'checkbox',
          accessibilityLabel: m.name,
          accessibilityState: { checked: on, disabled: locked },
          style: function (s) {
            return [styles.row, styles.rowBorder, styles.choice, { paddingLeft: 40 }, s && s.pressed && { opacity: 0.7 }]
          },
          onPress: function () { set('keepPlugins', m.id, !on) },
        },
        h(
          RN.View,
          { style: styles.choiceText },
          h(
            RN.Text,
            { style: styles.rowText, numberOfLines: 1 },
            m.name,
            author ? h(RN.Text, { style: styles.choiceSub }, '  ' + t(v, 'byAuthor', { name: author })) : null
          ),
          !whole && locked
            ? h(RN.Text, { style: styles.choiceSub }, t(v, 'neededBy', { name: pluginNames[kept[m.id]] || kept[m.id] }))
            : null
        ),
        h(
          RN.View,
          {
            style: {
              width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
              borderColor: on ? colors.brand : colors.muted, backgroundColor: on ? colors.brand : 'transparent', opacity: locked ? 0.5 : 1,
            },
          },
          on ? h(RN.Text, { style: { color: '#ffffff', fontSize: 13, lineHeight: 17, fontWeight: '700' } }, '\u2713') : null
        )
      )
    }

    return Object.keys(groups)
      // plugins without a repository last
      .sort(function (a, b) { return Number(!a) - Number(!b) || a.localeCompare(b) })
      .map(function (url) {
        const plugins = groups[url].sort(function (a, b) { return a.name.localeCompare(b.name) })
        const whole = Boolean(url) && state.keepRepos.indexOf(url) >= 0
        const count = plugins.filter(function (m) { return kept[m.id] }).length
        const unfolded = Boolean(open[0][url])
        const name = url ? repoNames[0][url] || url : t(v, 'noRepo')
        return h(
          RN.View,
          { key: url || 'zip', style: styles.card },
          // the switch stays outside the pressable part, so a tap on it never folds the card
          h(
            RN.View,
            { style: { flexDirection: 'row', alignItems: 'center', paddingRight: 14 } },
            h(
              RN.Pressable,
              {
                accessibilityRole: 'button',
                accessibilityLabel: name,
                accessibilityState: { expanded: unfolded },
                style: function (s) {
                  return [styles.row, styles.choice, { flex: 1 }, s && s.pressed && { opacity: 0.7 }]
                },
                onPress: function () {
                  open[1](Object.assign({}, open[0], { [url]: !unfolded }))
                },
              },
              h(RN.Text, { style: { color: colors.muted, fontSize: 18, width: 14, textAlign: 'center', transform: [{ rotate: unfolded ? '90deg' : '0deg' }] } }, '\u203A'),
              h(
                RN.View,
                { style: styles.choiceText },
                h(RN.Text, { style: [styles.rowText, { fontWeight: '600' }], numberOfLines: 1 }, name),
                h(RN.Text, { style: styles.choiceSub }, whole ? t(v, 'keepRepo') : count + ' / ' + plugins.length)
              )
            ),
            url && FormSwitch
              ? h(FormSwitch, {
                  accessibilityLabel: t(v, 'keepRepo') + ', ' + name,
                  value: whole,
                  onValueChange: function (on) { set('keepRepos', url, on) },
                })
              : null
          ),
          unfolded ? plugins.map(function (m) { return pluginRow(m, whole) }) : null
        )
      })
  }

  function SettingsView(props) {
    const v = getV(props && props.api) || runtimeV
    const React = v.react.React
    const RN = v.react.ReactNative
    const h = React.createElement

    const redraw = React.useState(0)[1]
    const state = readState(v)
    const ids = stillDisabled(v)
    const count = ids.length
    const pluginNames = getPluginNames(v)
    const rows = ids
      .map(function (id) {
        return { id: id, name: pluginNames[id] || id }
      })
      .sort(function (a, b) {
        return a.name.localeCompare(b.name)
      })
    const currentVersion = getCurrentVersion(v) || '?'

    const colors = {
      card: themeColor(v, ['CARD_PRIMARY_BG', 'BACKGROUND_SURFACE_HIGH', 'BACKGROUND_SECONDARY'], '#1e1f22'),
      border: themeColor(v, ['BORDER_SUBTLE', 'BACKGROUND_MODIFIER_ACCENT'], 'rgba(255,255,255,0.08)'),
      text: themeColor(v, ['TEXT_DEFAULT', 'TEXT_NORMAL', 'HEADER_PRIMARY'], '#f2f3f5'),
      muted: themeColor(v, ['TEXT_MUTED', 'CHANNEL_ICON'], '#949ba4'),
      brand: themeColor(v, ['BUTTON_FILLED_BRAND_BACKGROUND', 'BRAND_500'], '#5865f2'),
    }

    const styles = RN.StyleSheet.create({
      container: { flex: 1 },
      content: { padding: 16, gap: 16 },
      version: { color: colors.muted, fontSize: 13 },
      section: { gap: 8 },
      sectionLabel: {
        color: colors.muted,
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.4,
        marginLeft: 4,
      },
      card: {
        backgroundColor: colors.card,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
      },
      row: { paddingVertical: 12, paddingHorizontal: 14 },
      rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
      rowText: { color: colors.text, fontSize: 14 },
      empty: { color: colors.muted, fontSize: 14, textAlign: 'center', padding: 20 },
      button: {
        paddingVertical: 13,
        paddingHorizontal: 14,
        borderRadius: 12,
        alignItems: 'center',
        backgroundColor: colors.brand,
      },
      buttonText: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
      plainButton: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
      plainButtonText: { color: colors.text },
      choice: { flexDirection: 'row', alignItems: 'center', gap: 12 },
      choiceText: { flex: 1, gap: 2 },
      choiceSub: { color: colors.muted, fontSize: 12 },
      radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
      radioOn: { borderColor: colors.brand },
      radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand },
    })

    const children = [
      h(RN.Text, { key: 'ver', style: styles.version }, t(v, 'statusCurrent', { version: currentVersion })),
      h(
        RN.View,
        { key: 'mode', style: styles.section },
        h(RN.Text, { style: styles.sectionLabel }, t(v, 'newLabel').toUpperCase()),
        h(
          RN.View,
          { style: styles.card, accessibilityRole: 'radiogroup' },
          [['off', 'modeOff'], ['notify', 'modeNotify'], ['auto', 'modeAuto']].map(function (m, i) {
            const on = state.onNewVersion === m[0]
            return h(
              RN.Pressable,
              {
                key: m[0],
                accessibilityRole: 'radio',
                accessibilityState: { checked: on },
                style: function (s) {
                  return [styles.row, styles.choice, i > 0 && styles.rowBorder, s && s.pressed && { opacity: 0.7 }]
                },
                onPress: function () {
                  updateState(v, { onNewVersion: m[0] })
                  redraw(function (n) { return n + 1 })
                },
              },
              h(
                RN.View,
                { style: styles.choiceText },
                h(RN.Text, { style: styles.rowText }, t(v, m[1])),
                m[0] === 'auto' ? h(RN.Text, { style: styles.choiceSub }, t(v, 'modeAutoSub')) : null
              ),
              h(RN.View, { style: [styles.radio, on && styles.radioOn] }, on ? h(RN.View, { style: styles.radioDot }) : null)
            )
          })
        )
      ),
    ]

    if (count === 0) {
      children.push(
        h(
          RN.View,
          { key: 'card', style: styles.card },
          h(RN.Text, { style: styles.empty }, t(v, 'noBackup'))
        )
      )
    } else {
      children.push(
        h(
          RN.View,
          { key: 'list', style: styles.section },
          h(
            RN.Text,
            { style: styles.sectionLabel },
            t(v, 'disabledList', { count: count }).toUpperCase()
          ),
          h(
            RN.View,
            { style: styles.card },
            rows.map(function (row, i) {
              return h(
                RN.View,
                { key: row.id, style: [styles.row, i > 0 && styles.rowBorder] },
                h(RN.Text, { style: styles.rowText, numberOfLines: 1 }, row.name)
              )
            })
          )
        ),
        h(
          RN.Pressable,
          {
            key: 'restore',
            style: function (s) {
              return [styles.button, s && s.pressed && { opacity: 0.7 }]
            },
            onPress: function () {
              showRestoreConfirm(v)
            },
          },
          h(RN.Text, { style: styles.buttonText }, t(v, 'restoreBtn', { count: count }))
        ),
        h(
          RN.Pressable,
          {
            key: 'check',
            style: function (s) {
              return [styles.button, styles.plainButton, s && s.pressed && { opacity: 0.7 }]
            },
            onPress: function () {
              checkNewVersions(v, true)
            },
          },
          h(RN.Text, { style: [styles.buttonText, styles.plainButtonText] }, t(v, 'checkBtn'))
        )
      )
    }

    children.push(
      h(
        RN.View,
        { key: 'keep', style: styles.section },
        h(RN.Text, { style: styles.sectionLabel }, t(v, 'keepLabel').toUpperCase()),
        h(RN.Text, { style: [styles.version, { marginLeft: 4 }] }, t(v, 'keepSub')),
        h(KeepList, { v: v, colors: colors, styles: styles })
      )
    )

    return h(RN.ScrollView, { style: styles.container, contentContainerStyle: styles.content }, children)
  }

  let guardRan = false
  let pendingPrompt = null
  let promptShown = false
  let noticeShown = false
  let newChecked = false

  function runGuard(api) {
    if (guardRan) return
    try {
      const v = getV(api)
      if (!hasNative(v)) return
      runtimeV = v
      const currentVersion = getCurrentVersion(v)
      if (!currentVersion) return
      const state = readState(v)
      guardRan = true
      dbg('current=' + currentVersion + ' last=' + state.lastVersion)
      if (state.lastVersion === null) {
        updateState(v, { lastVersion: currentVersion })
        return
      }
      if (state.lastVersion === currentVersion) return
      const targets = collectEnabledTargets(v)
      if (targets.length === 0) {
        updateState(v, { lastVersion: currentVersion })
        return
      }
      pendingPrompt = { from: state.lastVersion, to: currentVersion, count: targets.length }
      dbg('update detected, ' + targets.length + ' plugin(s), waiting for user choice')
    } catch (e) {
      dbg('runGuard ERR ' + (e && e.stack || e))
    }
  }

  runGuard(undefined)

  exports.default = plugin({
    SettingsComponent: SettingsView,
    start: function (api) {
      try {
        const v = getV(api)
        if (!v) return
        runtimeV = v
        runGuard(api)
        try {
          addBanner(v, api.cleanup)
        } catch (e) {
          console.warn('[Update Guard] no message on the Plugins page', e)
        }
        if (pendingPrompt && !promptShown) {
          promptShown = true
          const prompt = pendingPrompt
          const show = function () {
            try {
              showUpdatePrompt(getV(api) || v, prompt)
            } catch (e) {
              dbg('prompt ERR ' + e)
            }
          }
          if (typeof setTimeout === 'function') setTimeout(show, 1500)
          else show()
        }
        // after the first screen is up, and never on top of the Valenced update question
        if (!pendingPrompt && !newChecked) {
          newChecked = true
          setTimeout(function () { checkNewVersions(getV(api) || v, false) }, 5000)
        }
        if (!noticeShown) {
          const notice = readState(v).pendingNotice
          if (notice && notice.count > 0) {
            noticeShown = true
            updateState(v, { pendingNotice: null })
            const showN = function () {
              try {
                showNotice(getV(api) || v, notice.count)
              } catch (e) {
                dbg('notice ERR ' + e)
              }
            }
            if (typeof setTimeout === 'function') setTimeout(showN, 1500)
            else showN()
          }
        }
      } catch (e) {
        dbg('start ERR ' + (e && e.stack || e))
      }
    },
  })

  return exports
})({})