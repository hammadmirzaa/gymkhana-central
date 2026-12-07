CREATE view vwChkoutFinal as
SELECT     Name, NoOfPersons, roomNo, AC, SUM(TTotal) AS ttotal, SUM(Tadvance) AS tadvance, SUM(Ptotal) AS ptotal, SUM(PAdvance) AS padvance, 
                      SUM(discount) AS discount, SUM(plac) AS plac, MAX(remarks) AS remarks, 'CHECK OUT' AS Type,sum(saletax) as SaleTax,sum(bedtax) as BedTax
FROM         dbo.vwChkoutTotal
GROUP BY Name, NoOfPersons, roomNo, AC
UNION ALL
SELECT     Name, NoOfPersons, roomNo, AC, SUM(TTotal) AS ttotal, SUM(Tadvance) AS tadvance, 0 AS ptotal, 0 AS padvance, SUM(discount) AS discount, 
                      SUM(plac) AS plac, MAX(remarks) AS remarks, 'DAY USE' AS Type,sum(saletax) as SaleTax,sum(bedtax) as BedTax
FROM         dbo.vwdayuseTotal
GROUP BY Name, NoOfPersons, roomNo, AC
UNION ALL
SELECT     Name, NoOfPersons, roomNo, AC, SUM(TTotal) AS ttotal, SUM(Tadvance) AS tadvance, SUM(Ptotal) AS ptotal, SUM(PAdvance) AS padvance, 
                      0 AS discount, 0 AS plac, ' ' AS remarks, 'OVER NIGHT' AS Type,sum(saletax) as SaleTax,sum(bedtax) as BedTax
FROM         dbo.vwOVERNIGHTTotal
GROUP BY Name, NoOfPersons, roomNo, AC

