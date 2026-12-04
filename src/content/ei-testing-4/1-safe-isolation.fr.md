---
title: Consignation : isoler, condamner, vérifier, tester, vérifier
minutes: 25
outcomes: lo1
---
## Pourquoi c'est important

La plupart des électriciens tués le sont sur des circuits qu'ils croyaient hors tension. Un circuit n'est hors tension **que** lorsque vous l'avez prouvé vous-même, avec un testeur qui fonctionne, à l'endroit où vous travaillez. Ne vous fiez jamais à la position d'un interrupteur, à une étiquette, à la parole d'un collègue, ni à un « stylo détecteur » sans contact.

## La séquence

:::figure safe-isolation
1 isoler et condamner, 2 vérifier le testeur sur une source connue sous tension, 3 tester chaque combinaison de conducteurs, 4 vérifier à nouveau le testeur.
:::

1. **Identifier** le circuit d'après les plans et les étiquettes.
2. **Isoler** au sectionneur ou au disjoncteur approprié, le **condamner** avec votre propre cadenas en gardant la clé, et poser une **étiquette d'avertissement** (« Danger : ne pas remettre sous tension, personne au travail »).
3. **Vérifier le testeur** sur une source connue sous tension (un boîtier de vérification ou une alimentation connue) pour montrer qu'il fonctionne.
4. **Tester** entre chaque paire de conducteurs au point de travail : pour un circuit monophasé **L–N, L–T, N–T**. (En triphasé, on ajoute chaque phase avec chaque autre phase, et chacune avec N et T.)
5. **Vérifier à nouveau le testeur** sur la source connue, pour montrer qu'il n'est pas tombé en panne pendant le test.

Alors seulement le circuit est prouvé hors tension.

:::warning
Si le testeur indique une tension à l'étape 4, **arrêtez**. Ne touchez à rien. Le mauvais circuit a peut-être été isolé, il existe peut-être une deuxième alimentation, ou un neutre emprunté à un autre circuit. Trouvez pourquoi avant de continuer.
:::

:::quiz procedural ce:A-1
? Vous avez isolé et condamné un circuit et vérifié votre testeur. Vous testez L–N et lisez 0 V. Que faites-vous ensuite ?
- Commencer le travail : le circuit est hors tension
+ Tester L–T et N–T, puis vérifier à nouveau le testeur
- Vérifier à nouveau le testeur, puis commencer
- Manœuvrer le disjoncteur pour le contrôler
> Toutes les combinaisons de conducteurs doivent être testées, puis le testeur vérifié à nouveau, avant que le circuit compte comme hors tension.
:::

## Le testeur

Utilisez un **vérificateur d'absence de tension bipolaire** (testeur agréé) avec des pointes de type **GS38**, protégées et à fusible : pointes métalliques courtes (4 mm ou moins, souvent 2 mm), gardes pour les doigts et cordons bien isolés (guide GS38 de l'autorité britannique de sécurité, le HSE). Un multimètre sur le mauvais calibre peut être endommagé ou vous tromper, et un détecteur sans contact ne peut pas prouver l'absence de tension.

:::quiz knowledge ce:A-1
? Pourquoi un détecteur de tension sans contact ne suffit-il pas pour prouver l'absence de tension ?
+ Il peut ne pas détecter une tension (câbles blindés, pile faible, position) et ne peut pas montrer qu'il fonctionne sur chaque conducteur
- Il est trop précis
- Il ne fonctionne qu'en courant continu
- Il doit toucher le conducteur
> Les détecteurs sans contact peuvent manquer une tension ; prouver l'absence de tension exige un testeur bipolaire sur chaque paire, vérifié avant et après.
:::

## Entraînez-vous avec le formateur

:::sim iso-single
Le pupitre de bornes du formateur n'est jamais relié au secteur : il lit quelles bornes vos pointes touchent et simule les tensions. Entraînez-vous à la séquence complète jusqu'à ce qu'elle devienne automatique.
:::

:::sim iso-fault
Dans « agir selon ce que vous trouvez », le circuit est parfois sous tension après l'isolement, ou le testeur tombe en panne. La bonne réponse est d'arrêter et de le signaler.
:::

:::quiz critical ce:A-1
? Vous vérifiez votre testeur, testez les trois paires à 0 V, puis le testeur échoue à la seconde vérification. Qu'est-ce que cela vous apprend ?
- Le circuit est hors tension ; le testeur a juste lâché à la fin
+ Les lectures à 0 V ne sont pas fiables : le testeur a pu tomber en panne avant. Prenez un testeur qui fonctionne et recommencez
- Seule la dernière lecture est fausse
- Le boîtier de vérification est défectueux, donc continuez
> Si le testeur échoue à la vérification finale, vous ne savez pas quand il est tombé en panne : aucune lecture à 0 V n'est fiable.
:::
