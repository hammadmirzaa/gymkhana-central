CREATE VIEW dbo.vwRoomSum2
AS
SELECT     Name, NoOfPersons, roomNo, AC, ISNULL(SUM(TTotal), 0) AS TTotal, ISNULL(SUM(Tadvance), 0) AS Tadvance, ISNULL(SUM(Ptotal), 0) AS Ptotal, 
                      ISNULL(SUM(PAdvance), 0) AS PAdvance, 'OVER NIGHT' AS Type
FROM         dbo.vwChkoutTotal
GROUP BY Name, NoOfPersons, roomNo, AC

