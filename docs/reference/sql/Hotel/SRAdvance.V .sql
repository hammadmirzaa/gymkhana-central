CREATE VIEW dbo.SRAdvance
AS
SELECT     SUM(ISNULL(Advance, 0)) AS Advance, SR
FROM         dbo.RoomClos
GROUP BY SR
