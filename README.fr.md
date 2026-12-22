# Calculateur des frais sur la dette publique

Cet outil est conçu de manière à fournir une estimation des coûts d'intérêt résultant des nouvelles propositions politiques et des mesures budgétaires.

Afin d'utiliser l'outil, il suffit de saisir les montants des recettes et des dépenses attendues de la proposition ou de la mesure. Les taux d'intérêt projetés par le DPB sont ensuite appliqués à la différence entre les revenus et les dépenses. Vous pourrez ainsi voir le surplus/déficit cumulatif incluant les frais d'intérêt sur la dette publique provenant d'une ou de plusieurs mesures. Les résultats sont reportés sur un horizon de 5 ans.

Par exemple, si une mesure est proposée et son coût est financé par la dette publique, alors des frais d'intérêt s'ajouteront au coût total de ladite mesure. De même, si une mesure est proposée et permet d'engranger de nouveaux revenus, alors ceux-ci permettront de réduire la dette publique et ainsi de réduire les frais d'intérêt payés sur celle-ci.

L'outil a été mis à jour afin de tenir compte des nouvelles projections des taux d'intérêt tirées de nos Perspectives économiques et financières (PEF).

[Version en ligne](https://www.pbo-dpb.ca/fr/research--recherches/tools--outils/public-debt-charges-calculator--calculateur-frais-dette-publique)

---

Documentation technique (en anglais) : [fonctionnement du système](docs/existing-system.md) et [améliorations](docs/improvements.md).

## Configuration

### Installation du projet

```
npm install
```

### Compilations et recharges à chaud pour le développement

```
npm run dev
```

### Compilation et miniaturisation pour la production

```
npm run build
```

### Exécution des tests

```
npm test
```

## Mise à jour du fichier Excel

Les résultats sont calculés dans le navigateur à partir des formules du fichier `src/assets/payload.xlsx`. Les nouvelles formules, valeurs, étiquettes, lignes et années financières proviennent toutes de ce fichier : **la mise à jour de l'outil ne nécessite normalement aucune modification du code**.

1. Dans Excel, enregistrer le fichier avec quelques valeurs d'entrée différentes de zéro. L'étape 3 peut ainsi comparer les résultats à ceux d'Excel; les utilisateurs partent toujours de 0.

2. Remplacer `src/assets/payload.xlsx` en conservant le même nom de fichier.

3. Vérifier que le fichier fonctionnera dans l'outil :

    ```
    npm run check-workbook
    ```

    Les erreurs (`ERROR`) doivent être corrigées dans Excel. Les avertissements (`WARNING`) n'empêchent pas la publication. Pour vérifier un fichier avant de remplacer l'actuel, exécuter `npm run check-workbook -- chemin/vers/fichier.xlsx`.

4. Mettre à jour la date présentée aux utilisateurs dans `src/static-variables.js`.

5. Essayer la nouvelle version localement avec `npm run dev`.

6. Déployer (voir [Déploiement](#déploiement)) ou générer les ressources avec `npm run build`.

> **Remarque :** `npm run build` ne vérifie pas le fichier Excel. Toujours effectuer l'étape 3 au préalable. L'action de déploiement effectue elle-même la vérification et s'arrête en cas d'erreur.

### Quand faut-il modifier le code?

- **Le fichier utilise une fonction non prise en charge.** Les fonctions prises en charge sont `SUM` (`SOMME`), `IF` (`SI`), `MAX`, `MIN`, `AVERAGE` (`MOYENNE`), `AND` (`ET`), `OR` (`OU`), `SUMPRODUCT` (`SOMMEPROD`) et `SUMIF` (`SOMME.SI`, critères numériques seulement). Pour toute autre fonction, la vérification indique la cellule et le nom anglais de la fonction. Il faut alors réécrire la formule dans Excel, ou ajouter la fonction à `src/calculator/functions.js` avec un test dans `tests/excelBehaviour.test.mjs`.
- **La feuille `machine_readable` nécessite une nouvelle unité, un nouveau type de ligne ou une nouvelle colonne.**

Les plages nommées, les tableaux Excel, les références à des colonnes entières (`A:A`) et les liens vers d'autres fichiers ne sont pas pris en charge. Utiliser plutôt des références de cellules ordinaires.

Les règles relatives à la feuille `machine_readable` sont décrites dans la [documentation technique](docs/existing-system.md#the-machine_readable-contract) (en anglais).

## Déploiement

Une action GitHub teste le calculateur, vérifie le classeur et génère les ressources. Cette action peut être déclenchée manuellement à la demande. Voir `.github/workflows/deploy.yml`.
