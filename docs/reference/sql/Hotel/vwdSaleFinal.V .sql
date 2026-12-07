CREATE view vwdSaleFinal as
(
 select cdate,sum(FB) as FB,sum(room) as room,sum(parsal) as parsal,sum(staff) as staff,sum(banq) as banq, sum(discount) as discount,sum(service)as service,sum(rent) as rent,sum(extra) as extra,sum(laundry) as laundry,sum(amount) as amount
 from vwdSale
 group by cdate
)

