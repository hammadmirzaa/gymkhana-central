CREATE VIEW dbo.vwRoomDetail
AS
SELECT        SR, SUM(Rent) AS Rent, SUM(Meal) AS FB, SUM(Phone) AS Phone, SUM(Mini) AS Mini, SUM(Sundry) AS Sundry, SUM(Extra) AS Extra, SUM(Landry) AS Landry, SUM(Advance) AS Advance, SUM(Cafe) AS Cafe, SUM(Pool) AS Pool, 
                         SUM(Hall) AS Hall, SUM(Marala) AS Marala
FROM            dbo.RoomClos
GROUP BY SR
