CREATE VIEW dbo.roomplaccredit
AS
SELECT     'C/o R' + Room + 'A/c ' + STR(LTRIM(SR)) + '  ' + UPPER(Name) AS Description, 0 AS Debit, ABS(Balance) AS Credit
FROM         dbo.CheckoutMain
WHERE     (SR IS NOT NULL) AND (Balance < 0)
UNION ALL
SELECT     'C/o R' + Room + 'A/c ' + STR(LTRIM(SR)) + '  ' + UPPER(Name) AS Description, ABS(Balance) AS Debit, 0 AS Credit
FROM         dbo.CheckoutMain
WHERE     (SR IS NOT NULL) AND (Balance > 0)
