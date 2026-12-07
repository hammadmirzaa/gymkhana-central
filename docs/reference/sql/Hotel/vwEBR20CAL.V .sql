create view vwEBR20CAL  as
SELECT     Department, sale, 0 AS Recoveryy, 0 AS advance, 0 AS Credit, 0 AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR20
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, 0 AS cash, cash + Recoveryy + advance + creditcard AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR20
WHERE     (BillType = 'Credit Card')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, Recoveryy + cash + advance AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR20
WHERE     (BillType = 'Cash')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, 0 AS cash, 0 AS Creditcard, cash + Recoveryy + advance + banks AS Banks, BillType
FROM         dbo.vwEBR20
WHERE     (BillType = 'Cheque')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, sale + Recoveryy + advance + credit AS Credit, 0 AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR20
WHERE     (BillType = 'Credit')
