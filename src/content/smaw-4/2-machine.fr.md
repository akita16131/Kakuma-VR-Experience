---
title: Le poste de soudage, l'intensité et la polarité
minutes: 20
outcomes: lo2
---
## Le circuit de soudage

Le soudage à l'électrode enrobée demande un circuit fermé : le **poste** (source de courant), le **câble de l'électrode** jusqu'au **porte-électrode**, l'**électrode**, l'**arc**, la **pièce**, et le **câble de masse** avec sa **pince de masse**, qui revient au poste. Si une partie du circuit est desserrée, sale ou cassée, l'arc est instable ou ne s'amorce pas.

:::tip
Fixez la pince de masse sur du métal propre et nu, aussi près de la soudure que possible. La rouille, la peinture ou une pince mal serrée font errer l'arc et chauffer la pince.
:::

## Courant alternatif et courant continu

Le poste fournit du courant alternatif (AC) ou du courant continu (DC), et beaucoup de postes fournissent les deux.

- **AC** change de sens 50 fois par seconde au Kenya. Les postes AC sont simples et bon marché. L'arc est un peu plus difficile à maintenir.
- **DC** circule dans un seul sens. L'arc est plus doux et plus facile à amorcer, ce qui aide l'apprenant.

En DC, on choisit la **polarité**, c'est-à-dire le sens du courant :

| Nom | Aussi appelé | L'électrode est | Usage courant |
|---|---|---|---|
| DCEP | DC+, polarité inverse | positive (+) | la plupart des électrodes, dont E7018 : pénétration plus profonde |
| DCEN | DC−, polarité directe | négative (−) | certaines E6013 et la tôle mince : moins de pénétration, fusion plus rapide |

**Lisez toujours la boîte d'électrodes** : elle indique le courant et la polarité nécessaires. Dans le formateur, l'étiquette de la boîte sur l'écran de réglage donne les mêmes informations, avec leur source.

:::quiz knowledge welder:D-13
? Sur un poste DC, le câble de l'électrode est branché sur la borne +. Comment cela s'appelle-t-il ?
+ DCEP (électrode positive, polarité inverse)
- DCEN (électrode négative, polarité directe)
- AC
- Circuit ouvert
> L'électrode est positive : c'est le courant continu électrode positive, aussi appelé polarité inverse.
:::

## Régler l'intensité

L'intensité (en ampères, A) règle la chaleur apportée à la pièce et la vitesse de fusion de l'électrode. Le diamètre de l'électrode fixe la plage : une âme plus épaisse supporte plus de courant. Par exemple, la fiche technique d'ESAB pour son électrode E7018 (OK 48.00) donne :

| Diamètre | Plage d'intensité |
|---|---|
| 2,5 mm | 70 à 110 A |
| 3,2 mm | 90 à 140 A |
| 4,0 mm | 120 à 190 A |

Commencez au milieu de la plage pour le soudage à plat, puis ajustez : moins pour le métal mince ou le soudage vertical et au plafond, plus pour le métal épais.

:::example
Électrode E7018 de 3,2 mm sur une tôle de 10 mm à plat : commencez vers 120 A. Si le cordon reste haut et étroit sur la surface et que l'arc a du mal à tenir, l'intensité est trop faible. Si l'électrode rougit sur toute sa longueur, qu'il y a beaucoup de projections et que les bords de la tôle sont rongés (caniveaux), elle est trop forte.
:::

:::quiz procedural welder:D-13
? Un apprenant soude avec une électrode E7018 de 3,2 mm à 85 A. L'arc s'éteint sans cesse et le cordon est haut et étroit. Que doit-il changer d'abord ?
- Passer en DCEN
+ Monter l'intensité vers 110 à 120 A
- Baisser l'intensité à 70 A
- Allonger l'arc
> 85 A est sous la plage de 90 à 140 A pour 3,2 mm. Trop peu de courant donne un cordon froid et étroit et un arc faible.
:::

## Le facteur de marche

Un poste de soudage chauffe. Son **facteur de marche** indique combien de temps, sur 10 minutes, il peut souder à une intensité donnée sans surchauffer. Un poste marqué « 160 A à 35 % » peut souder à 160 A pendant 3,5 minutes toutes les 10 minutes. À plus faible intensité, il peut souder plus longtemps. Si on le dépasse, la protection thermique coupe le poste, ou il s'abîme.

:::quiz critical welder:A-1
? Un poste est marqué 200 A à 30 % de facteur de marche. Vous allez souder à 200 A. Combien de temps environ pouvez-vous souder sur une période de 10 minutes ?
- 30 secondes
+ 3 minutes
- 7 minutes
- 10 minutes
> 30 % de 10 minutes font 3 minutes ; pendant les 7 autres minutes, le poste doit refroidir.
:::

## Vérifier le réglage

Avant d'amorcer :

1. Poste éteint ; vérifiez les câbles, l'isolation du porte-électrode et la pince.
2. Câble de l'électrode et câble de masse sur les bonnes bornes pour la polarité indiquée sur la boîte.
3. Pince de masse sur du métal propre près du joint.
4. Intensité réglée pour le diamètre de l'électrode et le travail.
5. Allumez. Tenez le porte-électrode de façon que l'électrode ne touche ni la pièce ni l'établi.

:::sim weld-plate
Dans le formateur, réglez l'électrode, le diamètre, l'intensité et la polarité sur l'écran de réglage. Une mauvaise polarité ou intensité apparaît ensuite comme cause de défauts dans votre rapport.
:::

:::quiz knowledge welder:D-13
? Où faut-il fixer la pince de masse ?
- Sur un pied de l'établi, n'importe où
- Sur du métal peint, pour ne pas marquer la pièce
+ Sur du métal propre et nu de la pièce, près de la soudure
- Sur le porte-électrode
> La pince de masse ferme le circuit. Du métal propre près de la soudure donne un arc stable.
:::
