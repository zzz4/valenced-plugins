(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

  const SELF_ID = 'zeno.update-guard'
  const COMMUNITY_REPO = 'https://community.valenced.app/index.json'

  const STRINGS = {
    en: {
      title: 'Update Guard',
      promptBody:
        'A new Valenced update has been detected ({from} -> {to}).\n\n{count} non-default plugin(s) are enabled and may crash after the update. Disable them now? The app will reload.\n\nYou can restore them later from the Update Guard settings.',
      keepBtn: 'Keep enabled',
      disableBtn: 'Disable & reload',
      restoredTitle: 'Plugins Restored',
      restoredBody: 'Restored {restored} plugin(s).',
      restoredFailed: ' ({failed} failed)',
      reloadNow: 'Reload Now',
      later: 'Later',
      statusCurrent: 'Current Valenced: {version}',
      statusLast: 'Last seen: {version}',
      statusBackup: 'Backed-up disabled plugins: {count}',
      restoreBtn: 'Restore disabled plugins ({count})',
      noBackup: 'No backed-up plugins to restore.',
    },
    fr: {
      title: 'Update Guard',
      promptBody:
        'Une nouvelle mise à jour de Valenced a été détectée ({from} -> {to}).\n\n{count} plugin(s) non officiel(s) sont activés et peuvent planter après la mise à jour. Les désactiver maintenant ? L\'app sera rechargée.\n\nTu pourras les restaurer plus tard depuis les réglages de Update Guard.',
      keepBtn: 'Les garder',
      disableBtn: 'Désactiver et recharger',
      restoredTitle: 'Plugins restaurés',
      restoredBody: '{restored} plugin(s) restauré(s).',
      restoredFailed: ' ({failed} en échec)',
      reloadNow: 'Recharger maintenant',
      later: 'Plus tard',
      statusCurrent: 'Valenced actuel : {version}',
      statusLast: 'Dernière version vue : {version}',
      statusBackup: 'Plugins désactivés sauvegardés : {count}',
      restoreBtn: 'Restaurer les plugins désactivés ({count})',
      noBackup: 'Aucun plugin sauvegardé à restaurer.',
    },
    bg: {
      title: 'Update Guard',
      promptBody:
        'Открито е ново обновление на Valenced ({from} -> {to}).\n\n{count} неофициални добавки са включени и може да се сринат след обновлението. Да ги изключа ли сега? Приложението ще се презареди.\n\nМожеш да ги възстановиш по-късно от настройките на Update Guard.',
      keepBtn: 'Остави ги включени',
      disableBtn: 'Изключи и презареди',
      restoredTitle: 'Добавките са възстановени',
      restoredBody: 'Възстановени добавки: {restored}.',
      restoredFailed: ' (неуспешни: {failed})',
      reloadNow: 'Презареди сега',
      later: 'По-късно',
      statusCurrent: 'Текущ Valenced: {version}',
      statusLast: 'Последно видяна версия: {version}',
      statusBackup: 'Запазени изключени добавки: {count}',
      restoreBtn: 'Възстанови изключените добавки ({count})',
      noBackup: 'Няма запазени добавки за възстановяване.',
    },
    cs: {
      title: 'Update Guard',
      promptBody:
        'Byla zjištěna nová aktualizace Valenced ({from} -> {to}).\n\nNeoficiální pluginy ({count}) jsou zapnuté a po aktualizaci mohou přestat fungovat. Vypnout je nyní? Aplikace se znovu načte.\n\nMůžeš je později obnovit v nastavení Update Guard.',
      keepBtn: 'Ponechat zapnuté',
      disableBtn: 'Vypnout a znovu načíst',
      restoredTitle: 'Pluginy obnoveny',
      restoredBody: 'Obnovené pluginy: {restored}.',
      restoredFailed: ' (selhalo: {failed})',
      reloadNow: 'Znovu načíst',
      later: 'Později',
      statusCurrent: 'Aktuální Valenced: {version}',
      statusLast: 'Naposledy viděno: {version}',
      statusBackup: 'Uložené vypnuté pluginy: {count}',
      restoreBtn: 'Obnovit vypnuté pluginy ({count})',
      noBackup: 'Žádné uložené pluginy k obnovení.',
    },
    da: {
      title: 'Update Guard',
      promptBody:
        'En ny Valenced-opdatering er registreret ({from} -> {to}).\n\n{count} uofficielle plugin(s) er aktiveret og kan gå ned efter opdateringen. Vil du deaktivere dem nu? Appen genindlæses.\n\nDu kan gendanne dem senere fra indstillingerne i Update Guard.',
      keepBtn: 'Behold aktiveret',
      disableBtn: 'Deaktiver og genindlæs',
      restoredTitle: 'Plugins gendannet',
      restoredBody: '{restored} plugin(s) gendannet.',
      restoredFailed: ' ({failed} mislykkedes)',
      reloadNow: 'Genindlæs nu',
      later: 'Senere',
      statusCurrent: 'Nuværende Valenced: {version}',
      statusLast: 'Sidst set: {version}',
      statusBackup: 'Gemte deaktiverede plugins: {count}',
      restoreBtn: 'Gendan deaktiverede plugins ({count})',
      noBackup: 'Ingen gemte plugins at gendanne.',
    },
    de: {
      title: 'Update Guard',
      promptBody:
        'Ein neues Valenced-Update wurde erkannt ({from} -> {to}).\n\n{count} inoffizielle(s) Plugin(s) sind aktiviert und könnten nach dem Update abstürzen. Jetzt deaktivieren? Die App wird neu geladen.\n\nDu kannst sie später in den Update-Guard-Einstellungen wiederherstellen.',
      keepBtn: 'Aktiviert lassen',
      disableBtn: 'Deaktivieren & neu laden',
      restoredTitle: 'Plugins wiederhergestellt',
      restoredBody: '{restored} Plugin(s) wiederhergestellt.',
      restoredFailed: ' ({failed} fehlgeschlagen)',
      reloadNow: 'Jetzt neu laden',
      later: 'Später',
      statusCurrent: 'Aktuelles Valenced: {version}',
      statusLast: 'Zuletzt gesehen: {version}',
      statusBackup: 'Gesicherte deaktivierte Plugins: {count}',
      restoreBtn: 'Deaktivierte Plugins wiederherstellen ({count})',
      noBackup: 'Keine gesicherten Plugins zum Wiederherstellen.',
    },
    el: {
      title: 'Update Guard',
      promptBody:
        'Εντοπίστηκε νέα ενημέρωση του Valenced ({from} -> {to}).\n\nΥπάρχουν {count} ανεπίσημα πρόσθετα ενεργοποιημένα που μπορεί να καταρρεύσουν μετά την ενημέρωση. Να απενεργοποιηθούν τώρα; Η εφαρμογή θα επαναφορτωθεί.\n\nΜπορείς να τα επαναφέρεις αργότερα από τις ρυθμίσεις του Update Guard.',
      keepBtn: 'Να μείνουν ενεργά',
      disableBtn: 'Απενεργοποίηση και επαναφόρτωση',
      restoredTitle: 'Τα πρόσθετα επαναφέρθηκαν',
      restoredBody: 'Επαναφέρθηκαν {restored} πρόσθετα.',
      restoredFailed: ' ({failed} απέτυχαν)',
      reloadNow: 'Επαναφόρτωση τώρα',
      later: 'Αργότερα',
      statusCurrent: 'Τρέχον Valenced: {version}',
      statusLast: 'Τελευταία έκδοση που εντοπίστηκε: {version}',
      statusBackup: 'Αποθηκευμένα απενεργοποιημένα πρόσθετα: {count}',
      restoreBtn: 'Επαναφορά απενεργοποιημένων προσθέτων ({count})',
      noBackup: 'Δεν υπάρχουν αποθηκευμένα πρόσθετα για επαναφορά.',
    },
    es: {
      title: 'Update Guard',
      promptBody:
        'Se ha detectado una nueva actualización de Valenced ({from} -> {to}).\n\n{count} plugin(s) no oficial(es) están activados y podrían fallar tras la actualización. ¿Desactivarlos ahora? La app se recargará.\n\nPuedes restaurarlos más tarde desde los ajustes de Update Guard.',
      keepBtn: 'Mantenerlos',
      disableBtn: 'Desactivar y recargar',
      restoredTitle: 'Plugins restaurados',
      restoredBody: '{restored} plugin(s) restaurado(s).',
      restoredFailed: ' ({failed} con error)',
      reloadNow: 'Recargar ahora',
      later: 'Más tarde',
      statusCurrent: 'Valenced actual: {version}',
      statusLast: 'Última versión vista: {version}',
      statusBackup: 'Plugins desactivados guardados: {count}',
      restoreBtn: 'Restaurar plugins desactivados ({count})',
      noBackup: 'No hay plugins guardados para restaurar.',
    },
    fi: {
      title: 'Update Guard',
      promptBody:
        'Uusi Valenced-päivitys havaittu ({from} -> {to}).\n\n{count} epävirallista laajennusta on käytössä, ja ne voivat kaatua päivityksen jälkeen. Poistetaanko ne käytöstä nyt? Sovellus ladataan uudelleen.\n\nVoit palauttaa ne myöhemmin Update Guardin asetuksista.',
      keepBtn: 'Pidä käytössä',
      disableBtn: 'Poista käytöstä ja lataa uudelleen',
      restoredTitle: 'Laajennukset palautettu',
      restoredBody: '{restored} laajennusta palautettu.',
      restoredFailed: ' ({failed} epäonnistui)',
      reloadNow: 'Lataa uudelleen nyt',
      later: 'Myöhemmin',
      statusCurrent: 'Nykyinen Valenced: {version}',
      statusLast: 'Viimeksi nähty: {version}',
      statusBackup: 'Tallennetut käytöstä poistetut laajennukset: {count}',
      restoreBtn: 'Palauta käytöstä poistetut laajennukset ({count})',
      noBackup: 'Ei tallennettuja laajennuksia palautettavaksi.',
    },
    hi: {
      title: 'Update Guard',
      promptBody:
        'Valenced का नया अपडेट मिला है ({from} -> {to}).\n\n{count} अनौपचारिक प्लगइन चालू हैं और अपडेट के बाद क्रैश हो सकते हैं। क्या उन्हें अभी बंद करें? ऐप दोबारा लोड होगा।\n\nआप उन्हें बाद में Update Guard की सेटिंग्स से वापस ला सकते हैं।',
      keepBtn: 'चालू रखें',
      disableBtn: 'बंद करें और रीलोड करें',
      restoredTitle: 'प्लगइन बहाल किए गए',
      restoredBody: '{restored} प्लगइन बहाल किए गए।',
      restoredFailed: ' ({failed} विफल)',
      reloadNow: 'अभी रीलोड करें',
      later: 'बाद में',
      statusCurrent: 'वर्तमान Valenced: {version}',
      statusLast: 'आखिरी देखा गया संस्करण: {version}',
      statusBackup: 'बैकअप किए गए बंद प्लगइन: {count}',
      restoreBtn: 'बंद किए गए प्लगइन बहाल करें ({count})',
      noBackup: 'बहाल करने के लिए कोई बैकअप प्लगइन नहीं है।',
    },
    hr: {
      title: 'Update Guard',
      promptBody:
        'Otkrivena je nova nadogradnja za Valenced ({from} -> {to}).\n\nNeslužbeni dodaci ({count}) su uključeni i mogu se srušiti nakon nadogradnje. Isključiti ih sada? Aplikacija će se ponovno učitati.\n\nMožeš ih kasnije vratiti u postavkama Update Guarda.',
      keepBtn: 'Zadrži uključeno',
      disableBtn: 'Isključi i ponovno učitaj',
      restoredTitle: 'Dodaci vraćeni',
      restoredBody: 'Vraćeno dodataka: {restored}.',
      restoredFailed: ' (neuspjelo: {failed})',
      reloadNow: 'Ponovno učitaj',
      later: 'Kasnije',
      statusCurrent: 'Trenutni Valenced: {version}',
      statusLast: 'Zadnja viđena verzija: {version}',
      statusBackup: 'Spremljeni isključeni dodaci: {count}',
      restoreBtn: 'Vrati isključene dodatke ({count})',
      noBackup: 'Nema spremljenih dodataka za vraćanje.',
    },
    hu: {
      title: 'Update Guard',
      promptBody:
        'Új Valenced-frissítést észleltünk ({from} -> {to}).\n\n{count} nem hivatalos bővítmény van bekapcsolva, és a frissítés után összeomolhat. Kikapcsolod őket most? Az alkalmazás újratöltődik.\n\nKésőbb visszaállíthatod őket az Update Guard beállításaiban.',
      keepBtn: 'Bekapcsolva hagyom',
      disableBtn: 'Kikapcsolás és újratöltés',
      restoredTitle: 'Bővítmények visszaállítva',
      restoredBody: '{restored} bővítmény visszaállítva.',
      restoredFailed: ' ({failed} sikertelen)',
      reloadNow: 'Újratöltés most',
      later: 'Később',
      statusCurrent: 'Jelenlegi Valenced: {version}',
      statusLast: 'Utoljára látott: {version}',
      statusBackup: 'Mentett kikapcsolt bővítmények: {count}',
      restoreBtn: 'Kikapcsolt bővítmények visszaállítása ({count})',
      noBackup: 'Nincs visszaállítható mentett bővítmény.',
    },
    id: {
      title: 'Update Guard',
      promptBody:
        'Pembaruan Valenced baru terdeteksi ({from} -> {to}).\n\n{count} plugin tidak resmi sedang aktif dan bisa crash setelah pembaruan. Nonaktifkan sekarang? Aplikasi akan dimuat ulang.\n\nKamu bisa memulihkannya nanti dari pengaturan Update Guard.',
      keepBtn: 'Biarkan aktif',
      disableBtn: 'Nonaktifkan & muat ulang',
      restoredTitle: 'Plugin dipulihkan',
      restoredBody: '{restored} plugin dipulihkan.',
      restoredFailed: ' ({failed} gagal)',
      reloadNow: 'Muat ulang sekarang',
      later: 'Nanti',
      statusCurrent: 'Valenced saat ini: {version}',
      statusLast: 'Terakhir terlihat: {version}',
      statusBackup: 'Plugin nonaktif yang dicadangkan: {count}',
      restoreBtn: 'Pulihkan plugin nonaktif ({count})',
      noBackup: 'Tidak ada plugin cadangan untuk dipulihkan.',
    },
    it: {
      title: 'Update Guard',
      promptBody:
        'È stato rilevato un nuovo aggiornamento di Valenced ({from} -> {to}).\n\n{count} plugin non ufficiali sono attivi e potrebbero andare in crash dopo l\'aggiornamento. Disattivarli ora? L\'app verrà ricaricata.\n\nPotrai ripristinarli più tardi dalle impostazioni di Update Guard.',
      keepBtn: 'Mantienili',
      disableBtn: 'Disattiva e ricarica',
      restoredTitle: 'Plugin ripristinati',
      restoredBody: '{restored} plugin ripristinati.',
      restoredFailed: ' ({failed} non riusciti)',
      reloadNow: 'Ricarica ora',
      later: 'Più tardi',
      statusCurrent: 'Valenced attuale: {version}',
      statusLast: 'Ultima versione vista: {version}',
      statusBackup: 'Plugin disattivati salvati: {count}',
      restoreBtn: 'Ripristina i plugin disattivati ({count})',
      noBackup: 'Nessun plugin salvato da ripristinare.',
    },
    ja: {
      title: 'Update Guard',
      promptBody:
        '新しい Valenced のアップデートを検出しました ({from} -> {to})。\n\n非公式プラグインが {count} 個有効になっており、アップデート後にクラッシュする可能性があります。今すぐ無効にしますか？アプリは再読み込みされます。\n\n後で Update Guard の設定から復元できます。',
      keepBtn: '有効のままにする',
      disableBtn: '無効にして再読み込み',
      restoredTitle: 'プラグインを復元しました',
      restoredBody: '{restored} 個のプラグインを復元しました。',
      restoredFailed: '（{failed} 個失敗）',
      reloadNow: '今すぐ再読み込み',
      later: 'あとで',
      statusCurrent: '現在の Valenced: {version}',
      statusLast: '最後に確認したバージョン: {version}',
      statusBackup: 'バックアップ済みの無効プラグイン: {count}',
      restoreBtn: '無効にしたプラグインを復元 ({count})',
      noBackup: '復元できるバックアップ済みプラグインはありません。',
    },
    ko: {
      title: 'Update Guard',
      promptBody:
        '새로운 Valenced 업데이트가 감지되었습니다 ({from} -> {to}).\n\n비공식 플러그인 {count}개가 활성화되어 있으며 업데이트 후 충돌할 수 있습니다. 지금 비활성화할까요? 앱이 다시 로드됩니다.\n\n나중에 Update Guard 설정에서 복원할 수 있습니다.',
      keepBtn: '계속 사용',
      disableBtn: '비활성화 후 다시 로드',
      restoredTitle: '플러그인 복원됨',
      restoredBody: '플러그인 {restored}개를 복원했습니다.',
      restoredFailed: ' ({failed}개 실패)',
      reloadNow: '지금 다시 로드',
      later: '나중에',
      statusCurrent: '현재 Valenced: {version}',
      statusLast: '마지막으로 확인한 버전: {version}',
      statusBackup: '백업된 비활성 플러그인: {count}',
      restoreBtn: '비활성화한 플러그인 복원 ({count})',
      noBackup: '복원할 백업된 플러그인이 없습니다.',
    },
    lt: {
      title: 'Update Guard',
      promptBody:
        'Aptiktas naujas Valenced naujinimas ({from} -> {to}).\n\nĮjungta neoficialių papildinių: {count}. Po naujinimo jie gali strigti. Išjungti juos dabar? Programa bus įkelta iš naujo.\n\nVėliau galėsi juos atkurti Update Guard nustatymuose.',
      keepBtn: 'Palikti įjungtus',
      disableBtn: 'Išjungti ir įkelti iš naujo',
      restoredTitle: 'Papildiniai atkurti',
      restoredBody: 'Atkurta papildinių: {restored}.',
      restoredFailed: ' (nepavyko: {failed})',
      reloadNow: 'Įkelti iš naujo dabar',
      later: 'Vėliau',
      statusCurrent: 'Dabartinis Valenced: {version}',
      statusLast: 'Paskutinė matyta versija: {version}',
      statusBackup: 'Išsaugoti išjungti papildiniai: {count}',
      restoreBtn: 'Atkurti išjungtus papildinius ({count})',
      noBackup: 'Nėra išsaugotų papildinių, kuriuos būtų galima atkurti.',
    },
    nl: {
      title: 'Update Guard',
      promptBody:
        'Er is een nieuwe Valenced-update gevonden ({from} -> {to}).\n\n{count} onofficiële plug-in(s) zijn ingeschakeld en kunnen na de update crashen. Nu uitschakelen? De app wordt opnieuw geladen.\n\nJe kunt ze later herstellen via de instellingen van Update Guard.',
      keepBtn: 'Ingeschakeld laten',
      disableBtn: 'Uitschakelen en herladen',
      restoredTitle: 'Plug-ins hersteld',
      restoredBody: '{restored} plug-in(s) hersteld.',
      restoredFailed: ' ({failed} mislukt)',
      reloadNow: 'Nu herladen',
      later: 'Later',
      statusCurrent: 'Huidige Valenced: {version}',
      statusLast: 'Laatst gezien: {version}',
      statusBackup: 'Opgeslagen uitgeschakelde plug-ins: {count}',
      restoreBtn: 'Uitgeschakelde plug-ins herstellen ({count})',
      noBackup: 'Geen opgeslagen plug-ins om te herstellen.',
    },
    no: {
      title: 'Update Guard',
      promptBody:
        'En ny Valenced-oppdatering er oppdaget ({from} -> {to}).\n\n{count} uoffisielle plugin(s) er aktivert og kan krasje etter oppdateringen. Deaktivere dem nå? Appen lastes inn på nytt.\n\nDu kan gjenopprette dem senere fra innstillingene til Update Guard.',
      keepBtn: 'Behold aktivert',
      disableBtn: 'Deaktiver og last inn på nytt',
      restoredTitle: 'Plugins gjenopprettet',
      restoredBody: '{restored} plugin(s) gjenopprettet.',
      restoredFailed: ' ({failed} mislyktes)',
      reloadNow: 'Last inn på nytt nå',
      later: 'Senere',
      statusCurrent: 'Nåværende Valenced: {version}',
      statusLast: 'Sist sett: {version}',
      statusBackup: 'Lagrede deaktiverte plugins: {count}',
      restoreBtn: 'Gjenopprett deaktiverte plugins ({count})',
      noBackup: 'Ingen lagrede plugins å gjenopprette.',
    },
    pl: {
      title: 'Update Guard',
      promptBody:
        'Wykryto nową aktualizację Valenced ({from} -> {to}).\n\nWłączone wtyczki nieoficjalne ({count}) mogą przestać działać po aktualizacji. Wyłączyć je teraz? Aplikacja zostanie przeładowana.\n\nMożesz je później przywrócić w ustawieniach Update Guard.',
      keepBtn: 'Zostaw włączone',
      disableBtn: 'Wyłącz i przeładuj',
      restoredTitle: 'Wtyczki przywrócone',
      restoredBody: 'Przywrócono wtyczek: {restored}.',
      restoredFailed: ' (błędy: {failed})',
      reloadNow: 'Przeładuj teraz',
      later: 'Później',
      statusCurrent: 'Obecny Valenced: {version}',
      statusLast: 'Ostatnio widziana wersja: {version}',
      statusBackup: 'Zapisane wyłączone wtyczki: {count}',
      restoreBtn: 'Przywróć wyłączone wtyczki ({count})',
      noBackup: 'Brak zapisanych wtyczek do przywrócenia.',
    },
    pt: {
      title: 'Update Guard',
      promptBody:
        'Uma nova atualização do Valenced foi detectada ({from} -> {to}).\n\n{count} plugin(s) não oficial(is) estão ativados e podem travar após a atualização. Desativá-los agora? O app será recarregado.\n\nVocê poderá restaurá-los depois nas configurações do Update Guard.',
      keepBtn: 'Manter ativados',
      disableBtn: 'Desativar e recarregar',
      restoredTitle: 'Plugins restaurados',
      restoredBody: '{restored} plugin(s) restaurado(s).',
      restoredFailed: ' ({failed} com falha)',
      reloadNow: 'Recarregar agora',
      later: 'Mais tarde',
      statusCurrent: 'Valenced atual: {version}',
      statusLast: 'Última versão vista: {version}',
      statusBackup: 'Plugins desativados salvos: {count}',
      restoreBtn: 'Restaurar plugins desativados ({count})',
      noBackup: 'Nenhum plugin salvo para restaurar.',
    },
    ro: {
      title: 'Update Guard',
      promptBody:
        'A fost detectată o nouă actualizare Valenced ({from} -> {to}).\n\n{count} plugin(uri) neoficiale sunt activate și pot cădea după actualizare. Le dezactivezi acum? Aplicația se va reîncărca.\n\nLe poți restaura mai târziu din setările Update Guard.',
      keepBtn: 'Păstrează-le',
      disableBtn: 'Dezactivează și reîncarcă',
      restoredTitle: 'Pluginuri restaurate',
      restoredBody: '{restored} plugin(uri) restaurate.',
      restoredFailed: ' ({failed} eșuate)',
      reloadNow: 'Reîncarcă acum',
      later: 'Mai târziu',
      statusCurrent: 'Valenced curent: {version}',
      statusLast: 'Ultima versiune văzută: {version}',
      statusBackup: 'Pluginuri dezactivate salvate: {count}',
      restoreBtn: 'Restaurează pluginurile dezactivate ({count})',
      noBackup: 'Niciun plugin salvat de restaurat.',
    },
    ru: {
      title: 'Update Guard',
      promptBody:
        'Обнаружено новое обновление Valenced ({from} -> {to}).\n\nВключённых неофициальных плагинов: {count}. После обновления они могут вызвать сбои. Отключить их сейчас? Приложение будет перезагружено.\n\nПозже их можно восстановить в настройках Update Guard.',
      keepBtn: 'Оставить включёнными',
      disableBtn: 'Отключить и перезагрузить',
      restoredTitle: 'Плагины восстановлены',
      restoredBody: 'Восстановлено плагинов: {restored}.',
      restoredFailed: ' (с ошибкой: {failed})',
      reloadNow: 'Перезагрузить сейчас',
      later: 'Позже',
      statusCurrent: 'Текущий Valenced: {version}',
      statusLast: 'Последняя замеченная версия: {version}',
      statusBackup: 'Сохранённые отключённые плагины: {count}',
      restoreBtn: 'Восстановить отключённые плагины ({count})',
      noBackup: 'Нет сохранённых плагинов для восстановления.',
    },
    sv: {
      title: 'Update Guard',
      promptBody:
        'En ny Valenced-uppdatering har upptäckts ({from} -> {to}).\n\n{count} inofficiella plugin(s) är aktiverade och kan krascha efter uppdateringen. Inaktivera dem nu? Appen laddas om.\n\nDu kan återställa dem senare i inställningarna för Update Guard.',
      keepBtn: 'Behåll aktiverade',
      disableBtn: 'Inaktivera och ladda om',
      restoredTitle: 'Plugins återställda',
      restoredBody: '{restored} plugin(s) återställda.',
      restoredFailed: ' ({failed} misslyckades)',
      reloadNow: 'Ladda om nu',
      later: 'Senare',
      statusCurrent: 'Nuvarande Valenced: {version}',
      statusLast: 'Senast sedd: {version}',
      statusBackup: 'Sparade inaktiverade plugins: {count}',
      restoreBtn: 'Återställ inaktiverade plugins ({count})',
      noBackup: 'Inga sparade plugins att återställa.',
    },
    th: {
      title: 'Update Guard',
      promptBody:
        'ตรวจพบการอัปเดต Valenced ใหม่ ({from} -> {to})\n\nปลั๊กอินที่ไม่เป็นทางการ {count} รายการเปิดใช้งานอยู่และอาจพังหลังอัปเดต ปิดใช้งานตอนนี้ไหม แอปจะโหลดใหม่\n\nคุณสามารถกู้คืนได้ภายหลังจากการตั้งค่า Update Guard',
      keepBtn: 'เปิดไว้ต่อ',
      disableBtn: 'ปิดและโหลดใหม่',
      restoredTitle: 'กู้คืนปลั๊กอินแล้ว',
      restoredBody: 'กู้คืนปลั๊กอิน {restored} รายการแล้ว',
      restoredFailed: ' (ล้มเหลว {failed})',
      reloadNow: 'โหลดใหม่ตอนนี้',
      later: 'ภายหลัง',
      statusCurrent: 'Valenced ปัจจุบัน: {version}',
      statusLast: 'เวอร์ชันที่เห็นล่าสุด: {version}',
      statusBackup: 'ปลั๊กอินที่ปิดและสำรองไว้: {count}',
      restoreBtn: 'กู้คืนปลั๊กอินที่ปิดไว้ ({count})',
      noBackup: 'ไม่มีปลั๊กอินสำรองให้กู้คืน',
    },
    tr: {
      title: 'Update Guard',
      promptBody:
        'Yeni bir Valenced güncellemesi algılandı ({from} -> {to}).\n\nResmî olmayan {count} eklenti etkin ve güncellemeden sonra çökebilir. Şimdi devre dışı bırakılsın mı? Uygulama yeniden yüklenecek.\n\nBunları daha sonra Update Guard ayarlarından geri yükleyebilirsin.',
      keepBtn: 'Etkin bırak',
      disableBtn: 'Devre dışı bırak ve yeniden yükle',
      restoredTitle: 'Eklentiler geri yüklendi',
      restoredBody: '{restored} eklenti geri yüklendi.',
      restoredFailed: ' ({failed} başarısız)',
      reloadNow: 'Şimdi yeniden yükle',
      later: 'Sonra',
      statusCurrent: 'Mevcut Valenced: {version}',
      statusLast: 'Son görülen sürüm: {version}',
      statusBackup: 'Yedeklenen devre dışı eklentiler: {count}',
      restoreBtn: 'Devre dışı eklentileri geri yükle ({count})',
      noBackup: 'Geri yüklenecek yedeklenmiş eklenti yok.',
    },
    uk: {
      title: 'Update Guard',
      promptBody:
        'Виявлено нове оновлення Valenced ({from} -> {to}).\n\nУвімкнених неофіційних плагінів: {count}. Після оновлення вони можуть спричинити збої. Вимкнути їх зараз? Застосунок буде перезавантажено.\n\nПізніше їх можна відновити в налаштуваннях Update Guard.',
      keepBtn: 'Залишити ввімкненими',
      disableBtn: 'Вимкнути й перезавантажити',
      restoredTitle: 'Плагіни відновлено',
      restoredBody: 'Відновлено плагінів: {restored}.',
      restoredFailed: ' (з помилкою: {failed})',
      reloadNow: 'Перезавантажити зараз',
      later: 'Пізніше',
      statusCurrent: 'Поточний Valenced: {version}',
      statusLast: 'Остання побачена версія: {version}',
      statusBackup: 'Збережені вимкнені плагіни: {count}',
      restoreBtn: 'Відновити вимкнені плагіни ({count})',
      noBackup: 'Немає збережених плагінів для відновлення.',
    },
    vi: {
      title: 'Update Guard',
      promptBody:
        'Đã phát hiện bản cập nhật Valenced mới ({from} -> {to}).\n\nCó {count} plugin không chính thức đang bật và có thể gặp sự cố sau khi cập nhật. Tắt chúng ngay bây giờ? Ứng dụng sẽ được tải lại.\n\nBạn có thể khôi phục chúng sau trong cài đặt Update Guard.',
      keepBtn: 'Giữ bật',
      disableBtn: 'Tắt và tải lại',
      restoredTitle: 'Đã khôi phục plugin',
      restoredBody: 'Đã khôi phục {restored} plugin.',
      restoredFailed: ' ({failed} lỗi)',
      reloadNow: 'Tải lại ngay',
      later: 'Để sau',
      statusCurrent: 'Valenced hiện tại: {version}',
      statusLast: 'Phiên bản thấy gần nhất: {version}',
      statusBackup: 'Plugin đã tắt được sao lưu: {count}',
      restoreBtn: 'Khôi phục plugin đã tắt ({count})',
      noBackup: 'Không có plugin sao lưu nào để khôi phục.',
    },
    'zh-cn': {
      title: 'Update Guard',
      promptBody:
        '检测到 Valenced 有新的更新 ({from} -> {to})。\n\n有 {count} 个非官方插件处于启用状态，更新后可能会崩溃。现在禁用它们吗？应用将重新加载。\n\n你可以稍后在 Update Guard 设置中恢复它们。',
      keepBtn: '保持启用',
      disableBtn: '禁用并重新加载',
      restoredTitle: '插件已恢复',
      restoredBody: '已恢复 {restored} 个插件。',
      restoredFailed: '（{failed} 个失败）',
      reloadNow: '立即重新加载',
      later: '稍后',
      statusCurrent: '当前 Valenced：{version}',
      statusLast: '上次检测到的版本：{version}',
      statusBackup: '已备份的已禁用插件：{count}',
      restoreBtn: '恢复已禁用的插件 ({count})',
      noBackup: '没有可恢复的已备份插件。',
    },
    'zh-tw': {
      title: 'Update Guard',
      promptBody:
        '偵測到 Valenced 有新的更新 ({from} -> {to})。\n\n有 {count} 個非官方外掛處於啟用狀態，更新後可能會當機。要現在停用嗎？應用程式將重新載入。\n\n你可以稍後在 Update Guard 設定中還原。',
      keepBtn: '保持啟用',
      disableBtn: '停用並重新載入',
      restoredTitle: '外掛已還原',
      restoredBody: '已還原 {restored} 個外掛。',
      restoredFailed: '（{failed} 個失敗）',
      reloadNow: '立即重新載入',
      later: '稍後',
      statusCurrent: '目前的 Valenced：{version}',
      statusLast: '上次偵測到的版本：{version}',
      statusBackup: '已備份的停用外掛：{count}',
      restoreBtn: '還原已停用的外掛 ({count})',
      noBackup: '沒有可還原的已備份外掛。',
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
    for (let i = 0; i < list.length; i++) {
      const entry = list[i]
      const id = entry && entry.manifest && entry.manifest.id
      if (!id || !isUnofficialTarget(entry)) continue
      const st = states[id]
      if (st && st.enabled === true) {
        targets.push({ id: id, requiredByUser: Boolean(st.requiredByUser) })
      }
    }
    return targets
  }

  function doDisable(v, toVersion) {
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
          nextBackup[item.id] = { requiredByUser: item.requiredByUser }
        })
        updateState(v, { lastVersion: toVersion, disabledBackup: nextBackup, pendingNotice: null })
        // Désactiver à chaud re-render l'UI en cours de route : on recharge tout de suite, sans 2e popup.
        reloadNow(v)
      }
    )
  }

  function restoreBackedUpPlugins(v, onComplete) {
    const state = readState(v)
    const entries = Object.keys(state.disabledBackup).map(function (id) {
      const data = state.disabledBackup[id]
      return { id: id, requiredByUser: Boolean(data && data.requiredByUser) }
    })

    if (entries.length === 0) {
      onComplete(0, 0)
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
        onComplete(succeeded.length, failed.length)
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

  function showUpdatePrompt(v, prompt) {
    showDiscordAlert(
      v,
      t(v, 'title'),
      t(v, 'promptBody', { from: prompt.from, to: prompt.to, count: prompt.count }),
      [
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
      ]
    )
  }

  function SettingsView(props) {
    const v = getV(props && props.api) || runtimeV
    const React = v.react.React
    const RN = v.react.ReactNative
    const h = React.createElement

    const statePair = React.useState(function () {
      return readState(v)
    })
    const state = statePair[0]
    const setState = statePair[1]

    const busyPair = React.useState(false)
    const busy = busyPair[0]
    const setBusy = busyPair[1]

    const currentVersion = getCurrentVersion(v) || 'unknown'
    const backupCount = Object.keys(state.disabledBackup).length

    const styles = RN.StyleSheet.create({
      container: { flex: 1 },
      content: { padding: 16, gap: 12 },
      card: {
        padding: 14,
        borderRadius: 10,
        backgroundColor: 'rgba(128,128,128,0.14)',
        gap: 6,
      },
      label: { color: '#f2f3f5', fontSize: 14 },
      button: {
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 10,
        alignItems: 'center',
        backgroundColor: '#5865f2',
      },
      buttonDisabled: { opacity: 0.45 },
      buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
    })

    function handleRestore() {
      if (busy || backupCount === 0) return
      setBusy(true)
      restoreBackedUpPlugins(v, function (restored, failed) {
        setBusy(false)
        setState(readState(v))
        const msg =
          t(v, 'restoredBody', { restored: restored }) +
          (failed > 0 ? t(v, 'restoredFailed', { failed: failed }) : '')
        if (failed === 0 && restored > 0) {
          reloadNow(v)
          return
        }
        showDiscordAlert(v, t(v, 'restoredTitle'), msg, [
          {
            text: t(v, 'reloadNow'),
            variant: 'primary',
            onPress: function () {
              reloadSafe(v)
            },
          },
          { text: t(v, 'later'), variant: 'secondary' },
        ])
      })
    }

    return h(
      RN.ScrollView,
      { style: styles.container, contentContainerStyle: styles.content },
      h(
        RN.View,
        { style: styles.card },
        h(RN.Text, { style: styles.label }, t(v, 'statusCurrent', { version: currentVersion })),
        h(
          RN.Text,
          { style: styles.label },
          t(v, 'statusLast', { version: state.lastVersion || 'none' })
        ),
        h(RN.Text, { style: styles.label }, t(v, 'statusBackup', { count: backupCount }))
      ),
      h(
        RN.Pressable,
        {
          style: [styles.button, (busy || backupCount === 0) && styles.buttonDisabled],
          disabled: busy || backupCount === 0,
          onPress: handleRestore,
        },
        h(
          RN.Text,
          { style: styles.buttonText },
          backupCount > 0 ? t(v, 'restoreBtn', { count: backupCount }) : t(v, 'noBackup')
        )
      )
    )
  }

  let guardRan = false
  let pendingPrompt = null
  let promptShown = false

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
      } catch (e) {
        dbg('start ERR ' + (e && e.stack || e))
      }
    },
  })

  return exports
})({})