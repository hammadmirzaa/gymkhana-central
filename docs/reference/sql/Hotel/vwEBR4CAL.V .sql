CREATE view vwEBR4CAL as
SELECT     Department, sale, 0 AS Recoveryy, 0 AS advance, 0 AS Credit, 0 AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR4
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, 0 AS cash, sale + Recoveryy + advance + creditcard AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR4
WHERE     (BillType = 'Credit Card')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, sale + Recoveryy + cash + advance AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR4
WHERE     (BillType = 'Cash')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, 0 AS cash, 0 AS Creditcard, sale + Recoveryy + advance + banks AS Banks, BillType
FROM         dbo.vwEBR4
WHERE     (BillType = 'Cheque')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, 0 AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR4
WHERE     (BillType = 'Credit')
